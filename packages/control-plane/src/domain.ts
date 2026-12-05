import { randomUUID } from 'node:crypto';
import { Store } from './store.ts';
import { Paperclip } from './native.ts';
import { fail, iso, uuidPattern } from './core.ts';
import type { Actor } from './types.ts';
export class Domain {
  private store: Store;
  private native: Paperclip;
  options: any;
  constructor(store: Store, native: Paperclip, options: any = {}) {
    this.options = options;
    this.store = store;
    this.native = native;
  }
  groups(actor: Actor) {
    return this.store.all('SELECT * FROM groups WHERE ownerUserId=? ORDER BY createdAt LIMIT 100', actor.id).flatMap(g => {
      try {
        return [this.store.own(actor, g.id)];
      } catch {
        return [];
      }
    });
  }
  createGroup(actor: Actor, input: any) {
    return this.store.command(actor, 'group:create', input, () => {
      if (this.store.get('SELECT COUNT(*) n FROM groups WHERE ownerUserId=?', actor.id).n >= 100) fail(409, 'GROUP_LIMIT');
      const group = {
        id: randomUUID(),
        name: input.name,
        ownerUserId: actor.id,
        revision: 1,
        createdAt: this.store.clock()
      };
      this.store.run('INSERT INTO groups VALUES (?,?,?,?,?)', group.id, group.name, group.ownerUserId, 1, group.createdAt);
      return {
        ...group,
        createdAt: iso(group.createdAt)
      };
    });
  }
  async attach(actor: Actor, groupId: string, input: any) {
    this.store.own(actor, groupId);
    if (!actor.companyIds.includes(input.paperclipCompanyId)) fail(403, 'MEMBERSHIP_REQUIRED');
    const company = await this.native.company(input.paperclipCompanyId, actor.credential);
    if (company?.id !== input.paperclipCompanyId) fail(403, 'NATIVE_SCOPE_MISMATCH');
    return this.store.command(actor, `company:attach:${groupId}`, input, () => {
      const prior = this.store.get('SELECT * FROM group_companies WHERE paperclipCompanyId=?', input.paperclipCompanyId);
      if (prior) {
        if (prior.groupId !== groupId || prior.kind !== input.kind) fail(409, 'COMPANY_ALREADY_BOUND');
        return prior;
      }
      if (this.store.get('SELECT COUNT(*) n FROM group_companies WHERE groupId=?', groupId).n >= 100) fail(409, 'GROUP_COMPANY_LIMIT');
      const row = {
        groupId,
        paperclipCompanyId: input.paperclipCompanyId,
        kind: input.kind,
        revision: 1,
        enabled: true
      };
      this.store.run('INSERT INTO group_companies(paperclipCompanyId,groupId,kind,revision) VALUES (?,?,?,?)', row.paperclipCompanyId, groupId, row.kind, 1);
      this.store.run('UPDATE groups SET revision=revision+1 WHERE id=?', groupId);
      return row;
    });
  }
  async bind(actor: Actor, companyId: string, input: any) {
    const c = this.store.company(actor, companyId);
    const agent = await this.native.agent(input.agentId, actor.credential);
    if (agent?.id !== input.agentId || agent.companyId !== companyId) fail(403, 'NATIVE_SCOPE_MISMATCH');
    if (input.roleClass === 'ceo' && agent.role !== 'ceo') fail(409, 'NATIVE_CEO_ROLE_REQUIRED');
    return this.store.command(actor, `employee:bind:${companyId}`, input, () => this.bindVerified(actor, companyId, input, agent, true));
  }
  bindVerified(actor: Actor, companyId: string, input: any, agent: any, humanAppointed: boolean) {
    const c = this.store.company(actor, companyId);
    const prior = this.store.get('SELECT * FROM employee_bindings WHERE agentId=?', input.agentId);
    if (prior && prior.companyId !== companyId) fail(409, 'EMPLOYEE_ALREADY_BOUND');
    const current = this.store.get('SELECT * FROM employee_bindings WHERE groupId=? AND employeeKey=? AND active=1', c.groupId, input.employeeKey);
    if (prior?.active && prior.employeeKey !== input.employeeKey) fail(409, 'EMPLOYEE_ALREADY_BOUND');
    const ceo = this.store.get("SELECT agentId FROM employee_bindings WHERE companyId=? AND roleClass='ceo' AND active=1", companyId);
    if (input.roleClass === 'ceo' && ceo && ceo.agentId !== (current?.agentId ?? input.agentId)) fail(409, 'CEO_ALREADY_BOUND');
    const employeeId = current?.employeeId ?? prior?.employeeId ?? randomUUID(),
      bindingEpoch = Math.max(current?.bindingEpoch ?? 0, prior?.bindingEpoch ?? 0) + 1;
    if (current && current.agentId !== input.agentId) this.store.run("UPDATE employee_bindings SET active=0,roleClass='staff',employeeKey=? WHERE agentId=?", current.employeeKey + '#retired-' + current.agentId, current.agentId);
    this.store.run(`INSERT INTO employee_bindings(agentId,companyId,groupId,employeeKey,roleClass,employeeId,bindingEpoch,humanAppointed,nativeRole,boundAt,active) VALUES (?,?,?,?,?,?,?,?,?,?,1)
      ON CONFLICT(agentId) DO UPDATE SET employeeKey=excluded.employeeKey,roleClass=excluded.roleClass,employeeId=excluded.employeeId,bindingEpoch=excluded.bindingEpoch,humanAppointed=excluded.humanAppointed,nativeRole=excluded.nativeRole,boundAt=excluded.boundAt,active=1`, input.agentId, companyId, c.groupId, input.employeeKey, input.roleClass, employeeId, bindingEpoch, humanAppointed ? 1 : 0, agent.role ?? 'unknown', this.store.clock());
    const bound = this.store.employeeDTO(this.store.get('SELECT * FROM employee_bindings WHERE agentId=?', input.agentId));
    this.store.run('INSERT INTO employee_history VALUES (?,?,?,?,?,?)', randomUUID(), employeeId, c.groupId, JSON.stringify(bound), agent.role ?? 'unknown', this.store.clock());
    return bound;
  }
  employees(actor: Actor, companyId: string) {
    this.store.company(actor, companyId);
    return this.store.all('SELECT * FROM employee_bindings WHERE companyId=? AND active=1 LIMIT 100', companyId).map(e => this.store.employeeDTO(e));
  }
  history(actor: Actor, id: string) {
    const employee = this.store.employee(actor, id);
    return this.store.all('SELECT * FROM employee_history WHERE employeeId=? ORDER BY rowid DESC LIMIT 100', employee.employeeId).reverse().map(r => ({
      revisionId: r.id,
      employee: JSON.parse(r.snapshotJson),
      nativeRole: r.nativeRole,
      createdAt: iso(r.createdAt)
    }));
  }
  async restoreEmployee(actor: Actor, id: string, input: any) {
    const current = this.store.employee(actor, id);
    this.store.writeGroup(actor, current.groupId);
    const source = this.store.get('SELECT * FROM employee_history WHERE id=? AND employeeId=?', input.sourceRevisionId, current.employeeId);
    if (!source) fail(403, 'SCOPE_DENIED');
    const snapshot = JSON.parse(source.snapshotJson),
      agent = await this.native.agent(snapshot.agentId, actor.credential);
    if (agent.companyId !== current.companyId || agent.id !== snapshot.agentId || snapshot.roleClass === 'ceo' && agent.role !== 'ceo') fail(403, 'NATIVE_EMPLOYEE_ROLE_CHANGED');
    return this.store.command(actor, `employee:restore:${current.employeeId}`, input, () => {
      if (this.store.employee(actor, id).bindingEpoch !== input.expectedBindingEpoch) fail(409, 'BINDING_EPOCH_CONFLICT');
      return this.bindVerified(actor, current.companyId, snapshot, agent, true);
    });
  }
  async projection(actor: Actor, groupId: string) {
    const group = this.store.own(actor, groupId);
    const companies = [];
    let pendingApprovals = 0;
    for (const binding of this.store.all('SELECT * FROM group_companies WHERE groupId=? LIMIT 100', groupId)) {
      const errors: string[] = [];
      const result = await Promise.allSettled([this.native.company(binding.paperclipCompanyId, actor.credential), this.native.agents(binding.paperclipCompanyId, actor.credential), this.native.issues(binding.paperclipCompanyId, actor.credential), this.native.runs(binding.paperclipCompanyId, actor.credential), this.native.approvals(binding.paperclipCompanyId, actor.credential)]);
      const [company, agents, issues, runs, approvals] = result.map((r, index) => {
        if (r.status === 'fulfilled') return r.value;
        errors.push(['company', 'agents', 'issues', 'runs', 'approvals'][index] + ':unavailable');
        return null;
      });
      const safeArray = (list: any, name: string) => {
        if (!Array.isArray(list)) {
          if (list !== null) errors.push(name + ':invalid');
          return [];
        }
        if (list.some(x => !x || !uuidPattern.test(x.id) || x.companyId !== binding.paperclipCompanyId)) {
          errors.push(name + ':scope_mismatch');
          return [];
        }
        return list;
      };
      const agentList = safeArray(agents, 'agents'),
        issueList = safeArray(issues, 'issues'),
        runList = safeArray(runs, 'runs'),
        approvalList = safeArray(approvals, 'approvals');
      const pending = approvalList.filter((a: any) => a.status === 'pending');
      pendingApprovals += pending.length;
      for (const approval of pending) {
        const binding = this.store.get('SELECT id FROM approval_bindings WHERE nativeApprovalId=? AND groupId=?', approval.id, groupId);
        this.store.notify(groupId, 'approval', binding?.id ?? approval.id);
      }
      for (const run of runList.filter((r: any) => ['failed', 'timed_out'].includes(r.status))) this.store.notify(groupId, 'failure', run.id);
      const validCompany = company?.id === binding.paperclipCompanyId ? {
        id: company.id,
        name: typeof company.name === 'string' ? company.name.slice(0, 200) : null,
        status: typeof company.status === 'string' ? company.status.slice(0, 200) : null
      } : null;
      if (company && !validCompany) errors.push('company:scope_mismatch');
      const employees = this.store.all('SELECT * FROM employee_bindings WHERE companyId=? AND active=1 LIMIT 100', binding.paperclipCompanyId).map(e => ({
        binding: this.store.employeeDTO(e),
        nativeStatus: agentList.find((a: any) => a.id === e.agentId)?.status ?? null,
        href: this.native.link('agents', e.agentId)
      }));
      companies.push({
        binding: {
          ...binding,
          enabled: !!binding.enabled
        },
        native: validCompany,
        employees,
        statusCounts: {
          agents: agentList.length,
          issues: issueList.length,
          runningRuns: runList.filter((r: any) => r.status === 'running').length,
          failedRuns: runList.filter((r: any) => ['failed', 'timed_out'].includes(r.status)).length,
          pendingApprovals: pending.length
        },
        countsScope: 'native_returned_lists',
        runsLimit: 200,
        observedAt: iso(this.store.clock()),
        errors,
        href: this.native.link('companies', binding.paperclipCompanyId)
      });
    }
    const count = (sql: string) => this.store.get(sql, groupId).n;
    return {
      group,
      companies,
      stats: {
        memoryDocuments: count('SELECT COUNT(*) n FROM memory_documents WHERE groupId=?'),
        reports: count('SELECT COUNT(*) n FROM research_reports WHERE groupId=?'),
        unsupportedReports: this.store.all('SELECT dataJson FROM research_reports WHERE groupId=?', groupId).filter(r => !JSON.parse(r.dataJson).gate.supported).length,
        queuedOperations: count("SELECT COUNT(*) n FROM operations WHERE groupId=? AND state IN ('queued','applying','applied','unknown_effect','blocked')"),
        pendingApprovals
      },
      setup: {
        capacity: count('SELECT COUNT(*) n FROM capacity_configs WHERE groupId=?') ? 'configured' : 'unset',
        dailyRoutine: this.store.get("SELECT state FROM routine_registrations WHERE groupId=? ORDER BY rowid DESC LIMIT 1", groupId)?.state === 'registered' ? 'registered' : this.store.get('SELECT operationId FROM routine_registrations WHERE groupId=?', groupId) ? 'unknown_effect' : 'unset',
        externalDelivery: 'unset',
        runtimeBridge: count('SELECT COUNT(*) n FROM admissions a JOIN capacity_reservations r ON r.id=a.reservationId WHERE r.groupId=?') ? 'controller_receipts_observed' : 'unavailable',
        controllerConfiguration: this.options.controllerKeyFile && this.options.trustedRuntimePolicyDigest ? 'configured' : 'unset',
        controllerReceipts: count('SELECT COUNT(*) n FROM admissions a JOIN capacity_reservations r ON r.id=a.reservationId WHERE r.groupId=?'),
        liveBridgeProof: 'unverified',
        deployment: 'blocked'
      }
    };
  }
}
