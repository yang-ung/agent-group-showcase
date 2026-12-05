import { randomUUID } from 'node:crypto';
import { Store } from './store.ts';
import { Paperclip } from './native.ts';
import { fail, iso } from './core.ts';
import type { Actor, CapacityDTO } from './types.ts';
// Storage-only codec: finite API inputs are bounded at 1000; SQLite stays NOT NULL.
const UNLIMITED_SLOTS = Number.MAX_SAFE_INTEGER;
export class Capacity {
  store: Store;
  native: Paperclip;
  bindings: Record<string, string>;
  constructor(store: Store, native: Paperclip, bindings: Record<string, string> = {}) {
    this.store = store;
    this.native = native;
    this.bindings = bindings;
  }
  account(ref: string) {
    const canonical = (Object.hasOwn(this.bindings, ref) ? this.bindings[ref] : undefined) ?? (Object.values(this.bindings).includes(ref) ? ref : null);
    if (!canonical) fail(409, 'PROVIDER_ACCOUNT_UNBOUND');
    return canonical;
  }
  getConfig(groupId: string, accountRef: string): CapacityDTO | null {
    accountRef = this.account(accountRef);
    const c = this.store.get('SELECT * FROM capacity_configs WHERE groupId=? AND accountRef=?', groupId, accountRef);
    if (!c) return null;
    const {
      allowedModesJson,
      ...fields
    } = c;
    return {
      ...fields,
      maxSlots: fields.maxSlots === UNLIMITED_SLOTS ? null : fields.maxSlots,
      allowedModes: JSON.parse(allowedModesJson)
    };
  }
  config(actor: Actor, groupId: string, accountRef: string, input: any) {
    this.store.writeGroup(actor, groupId);
    accountRef = this.account(accountRef);
    return this.store.tx(() => {
      const lane = this.store.get('SELECT groupId FROM provider_lanes WHERE canonicalAccount=?', accountRef);
      if (lane && lane.groupId !== groupId) fail(409, 'ACCOUNT_OWNED_BY_OTHER_GROUP');
      this.store.run('INSERT OR IGNORE INTO provider_lanes VALUES (?,?)', accountRef, groupId);
      const current = this.getConfig(groupId, accountRef);
      if (input.expectedRevision !== undefined && input.expectedRevision !== (current?.revision ?? 0)) fail(409, 'REVISION_CONFLICT');
      const held = this.store.get("SELECT COUNT(*) n FROM capacity_reservations WHERE groupId=? AND accountRef=? AND state IN ('held','running')", groupId, accountRef).n;
      if (current && held && (current.unit !== input.unit || current.periodKey !== input.periodKey)) fail(409, 'OUTSTANDING_HOLDS');
      const config = {
        groupId,
        accountRef,
        maxSlots: input.maxSlots,
        periodBudgetUnits: input.periodBudgetUnits,
        periodKey: input.periodKey,
        unit: input.unit,
        revision: (current?.revision ?? 0) + 1,
        allowedModes: input.allowedModes ?? [],
        discoveryBudgetUnits: input.discoveryBudgetUnits ?? 0
      };
      if (new Set(config.allowedModes).size !== config.allowedModes.length) fail(422, 'DUPLICATE_MODE');
      this.store.run(`INSERT INTO capacity_configs(groupId,accountRef,maxSlots,periodBudgetUnits,periodKey,unit,revision,allowedModesJson,discoveryBudgetUnits) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(groupId,accountRef) DO UPDATE SET maxSlots=excluded.maxSlots,periodBudgetUnits=excluded.periodBudgetUnits,periodKey=excluded.periodKey,unit=excluded.unit,revision=excluded.revision,allowedModesJson=excluded.allowedModesJson,discoveryBudgetUnits=excluded.discoveryBudgetUnits`, groupId, accountRef, config.maxSlots === null ? UNLIMITED_SLOTS : config.maxSlots, config.periodBudgetUnits, config.periodKey, config.unit, config.revision, JSON.stringify(config.allowedModes), config.discoveryBudgetUnits);
      this.store.audit(actor, 'capacity:configure', groupId, input);
      return config;
    });
  }
  dto(row: any) {
    const {
      discovery,
      ...fields
    } = row;
    return {
      ...fields,
      createdAt: iso(row.createdAt)
    };
  }
  reserveInTransaction(actor: Actor, groupId: string, input: any, discovery = false) {
    input = {
      ...input,
      accountRef: this.account(input.accountRef)
    };
    const c = this.getConfig(groupId, input.accountRef);
    if (!c) fail(409, 'CAPACITY_UNSET');
    const slots = this.store.get("SELECT COUNT(*) n FROM capacity_reservations WHERE groupId=? AND accountRef=? AND state IN ('held','running')", groupId, input.accountRef).n;
    const used = this.store.get("SELECT COALESCE(SUM(CASE WHEN state='settled' THEN actualUnits ELSE units END),0) n FROM capacity_reservations WHERE groupId=? AND accountRef=? AND periodKey=? AND unit=?", groupId, input.accountRef, c.periodKey, c.unit).n;
    if ((c.maxSlots !== null && slots >= c.maxSlots) || used + input.units > c.periodBudgetUnits) fail(409, 'CAPACITY_EXHAUSTED');
    if (discovery) {
      const discoveryUsed = this.store.get("SELECT COALESCE(SUM(CASE WHEN state='settled' THEN actualUnits ELSE units END),0) n FROM capacity_reservations WHERE groupId=? AND accountRef=? AND periodKey=? AND unit=? AND discovery=1", groupId, input.accountRef, c.periodKey, c.unit).n;
      if (discoveryUsed + input.units > c.discoveryBudgetUnits) fail(409, 'DISCOVERY_BUDGET_EXHAUSTED');
    }
    const row = {
      id: randomUUID(),
      groupId,
      accountRef: input.accountRef,
      companyId: input.companyId,
      agentId: input.agentId,
      units: input.units,
      actualUnits: null,
      unit: c.unit,
      periodKey: c.periodKey,
      operationId: input.operationId ?? null,
      state: 'held',
      nativeRunId: null,
      createdAt: this.store.clock()
    };
    this.store.run('INSERT INTO capacity_reservations(id,groupId,accountRef,companyId,agentId,units,actualUnits,unit,periodKey,operationId,state,nativeRunId,createdAt,discovery) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', row.id, groupId, row.accountRef, row.companyId, row.agentId, row.units, null, row.unit, row.periodKey, row.operationId, 'held', null, row.createdAt, discovery ? 1 : 0);
    return this.dto(row);
  }
  reserve(actor: Actor, groupId: string, input: any) {
    this.store.writeGroup(actor, groupId);
    const company = this.store.company(actor, input.companyId);
    if (company.groupId !== groupId) fail(403, 'SCOPE_DENIED');
    this.store.employee(actor, input.agentId, input.companyId);
    if (input.operationId) {
      const op = this.store.get('SELECT * FROM operations WHERE id=?', input.operationId);
      if (!op || op.groupId !== groupId) fail(403, 'SCOPE_DENIED');
    }
    return this.store.command(actor, `reserve:${groupId}`, input, () => this.reserveInTransaction(actor, groupId, input));
  }
  ledger(actor: Actor, groupId: string) {
    this.store.own(actor, groupId);
    return {
      configs: this.store.all('SELECT accountRef FROM capacity_configs WHERE groupId=? LIMIT 100', groupId).map(c => this.getConfig(groupId, c.accountRef)),
      reservations: this.store.all('SELECT * FROM capacity_reservations WHERE groupId=? ORDER BY rowid DESC LIMIT 100', groupId).map(r => this.dto(r)),
      providerQuotaObservation: 'UNKNOWN'
    };
  }
  async settle(actor: Actor, id: string, input: any) {
    const initial = this.store.get('SELECT * FROM capacity_reservations WHERE id=?', id);
    if (!initial) fail(403, 'SCOPE_DENIED');
    this.store.writeGroup(actor, initial.groupId);
    if (this.store.get('SELECT id FROM admissions WHERE reservationId=?', id)) fail(409, 'CONTROLLER_SETTLEMENT_REQUIRED');
    if (input.nativeRunId) {
      const r = await this.native.run(input.nativeRunId, actor.credential);
      if (r.id !== input.nativeRunId || r.companyId !== initial.companyId || r.agentId !== initial.agentId || !['succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted'].includes(r.status)) fail(409, 'RUN_NOT_CONFIRMED_STOPPED');
    }
    return this.store.tx(() => {
      const row = this.store.get('SELECT * FROM capacity_reservations WHERE id=?', id);
      if (row.state === 'settled') {
        if (row.actualUnits !== input.actualUnits || row.nativeRunId !== (input.nativeRunId ?? null)) fail(409, 'SETTLEMENT_CONFLICT');
        return this.dto(row);
      }
      this.store.run("UPDATE capacity_reservations SET state='settled',actualUnits=?,nativeRunId=? WHERE id=?", input.actualUnits, input.nativeRunId ?? null, id);
      this.store.audit(actor, 'capacity:settle', id, input);
      return this.dto({
        ...row,
        state: 'settled',
        actualUnits: input.actualUnits,
        nativeRunId: input.nativeRunId ?? null
      });
    });
  }
}
