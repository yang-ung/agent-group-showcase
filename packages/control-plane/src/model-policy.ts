import type { IncomingMessage } from 'node:http';
import { Store } from './store.ts';
import { Auth } from './auth.ts';
import type { Paperclip } from './native.ts';
import type { Authority } from './authority.ts';
import { digest, fail, nativeId, validate } from './core.ts';
import type { Actor, ControlPlaneOptions, ModelPolicyDTO, ModelPolicyInput, ModelProfileDescriptor } from './types.ts';

const fixed: ModelProfileDescriptor = { id: 'chatgpt-sol', label: 'Sol', backend: 'chatgpt', model: 'gpt-6.1-sol' };
export const modelProfileSchema = {
  type: 'object', additionalProperties: false, required: ['id', 'label', 'backend', 'model'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 100, pattern: '^[a-zA-Z0-9_.-]+$' },
    label: { type: 'string', minLength: 1, maxLength: 200 },
    backend: { enum: ['chatgpt', 'freellmapi'] },
    model: { type: 'string', minLength: 1, maxLength: 256 }
  },
  allOf: [{ anyOf: [
    { type: 'object', properties: { backend: { const: 'chatgpt' }, model: { const: 'gpt-6.1-sol' } } },
    { type: 'object', properties: { backend: { const: 'freellmapi' }, model: {
      type: 'string', pattern: '^[a-z][a-z0-9_-]*:[A-Za-z0-9@][A-Za-z0-9._/:@+-]*$',
      // JavaScript의 $는 마지막 개행 앞에도 매치하므로 명시적으로 제외한다.
      allOf: [{ type: 'string', pattern: '^(?!(?:auto|fusion|group|profile|custom):)(?![\\s\\S]*[\\r\\n])' }]
    } } }
  ] }]
};
export function modelCatalog(configured?: ModelProfileDescriptor[]): ModelProfileDescriptor[] {
  const entries = configured ?? [fixed];
  validate({ type: 'array', items: modelProfileSchema, maxItems: 256 }, entries);
  const ids = new Set<string>();
  for (const p of entries) {
    if (ids.has(p.id)) fail(422, 'MODEL_PROFILE_DUPLICATE');
    ids.add(p.id);
    if (p.id === fixed.id && (p.backend !== fixed.backend || p.model !== fixed.model)) fail(422, 'FIXED_MODEL_PROFILE_REQUIRED');
  }
  if (entries.length + (ids.has(fixed.id) ? 0 : 1) > 256) fail(422, 'MODEL_CATALOG_TOO_LARGE');
  // 미설정 직원의 기존 고정 Sol 경로는 카탈로그 추가와 무관하게 유지한다.
  return (ids.has(fixed.id) ? entries : [fixed, ...entries]).map(p => ({ ...p }));
}

export class ModelPolicies {
  private store: Store;
  private native: Paperclip;
  private authority: Authority;
  private auth: Auth;
  private catalog: ModelProfileDescriptor[];
  private catalogDigest: string;
  constructor(store: Store, native: Paperclip, authority: Authority, options: ControlPlaneOptions) {
    this.store = store; this.native = native; this.authority = authority;
    this.auth = new Auth(native, store, new Set(options.allowedOrigins));
    this.catalog = modelCatalog(options.modelProfiles);
    this.catalogDigest = digest(this.catalog);
  }
  private binding(actor: Actor, id?: string) {
    const employeeId = id ?? actor.employee?.employeeId;
    if (!employeeId || actor.type === 'worker' && employeeId !== actor.employee?.employeeId) fail(403, 'SCOPE_DENIED');
    nativeId(employeeId);
    const e = this.store.employee(actor, employeeId), c = this.store.company(actor, e.companyId);
    if (e.employeeId !== employeeId || !c.enabled || c.groupId !== e.groupId) fail(403, 'SCOPE_DENIED');
    const own = actor.employee;
    if (actor.type === 'worker' && (!own || actor.historicalStopOnly || e.agentId !== actor.id || e.bindingEpoch !== own.bindingEpoch || e.companyId !== own.companyId || e.groupId !== own.groupId || e.roleClass !== own.roleClass || e.nativeRole !== actor.nativeRole)) fail(403, 'BINDING_EPOCH_CONFLICT');
    return e;
  }
  private unchanged(actor: Actor, e: any) {
    const current = this.binding(actor, e.employeeId);
    if (digest(this.store.employeeDTO(current)) !== digest(this.store.employeeDTO(e)) || current.nativeRole !== e.nativeRole) fail(409, 'BINDING_EPOCH_CONFLICT');
    return current;
  }
  private async owner(actor: Actor, req?: IncomingMessage) {
    if (actor.type !== 'operator' || !actor.credential.cookie || actor.credential.bearer) fail(403, 'HUMAN_BROWSER_REQUIRED');
    if (req) {
      if (req.headers.cookie !== actor.credential.cookie) fail(403, 'HUMAN_BROWSER_REQUIRED');
      this.authority.browser(req, actor);
    }
    const fresh = await this.auth.operator({ headers: { cookie: actor.credential.cookie } } as IncomingMessage);
    if (fresh.id !== actor.id) fail(403, 'HUMAN_BROWSER_REQUIRED');
    return fresh;
  }
  private async verified(actor: Actor, e: any) {
    const a = await this.native.agent(e.agentId, actor.credential);
    if (!a || a.id !== e.agentId || a.companyId !== e.companyId) fail(403, 'NATIVE_EMPLOYEE_MISMATCH');
    if (!(actor.type === 'operator' ? ['idle', 'active', 'running', 'paused', 'error'] : ['idle', 'active', 'running']).includes(a.status)) fail(403, 'NATIVE_EMPLOYEE_INACTIVE');
    if (a.role !== e.nativeRole) fail(403, 'NATIVE_ROLE_CHANGED');
    const c = await this.native.company(e.companyId, actor.credential);
    if (c?.id !== e.companyId || c.status !== 'active') fail(403, 'NATIVE_COMPANY_INACTIVE');
    this.unchanged(actor, e);
  }
  async profiles(actor: Actor, groupId: string) {
    if (actor.type !== 'operator') fail(403, 'SCOPE_DENIED');
    actor = await this.owner(actor); this.store.own(actor, groupId);
    return this.catalog.map(p => ({ ...p }));
  }
  private policy(e: any): ModelPolicyDTO {
    const row = this.store.get('SELECT * FROM employee_model_policies WHERE employeeId=? ORDER BY revision DESC LIMIT 1', e.employeeId);
    const saved: ModelPolicyDTO | undefined = row ? JSON.parse(row.dataJson) : undefined;
    const ids = saved?.orderedProfileIds ?? [fixed.id];
    // 현재 카탈로그는 CAS에만 반영한다. 저장된 설명자의 교체는 명시적 재저장이 필요하다.
    const profiles = saved?.profiles ?? [fixed];
    const policy = {
      employeeId: e.employeeId, bindingEpoch: saved?.bindingEpoch ?? e.bindingEpoch,
      revision: saved?.revision ?? 0, catalogDigest: this.catalogDigest,
      orderedProfileIds: [...ids], profiles: profiles.map(p => ({ ...p })),
      source: saved ? 'employee_policy' as const : 'service_fixed_default' as const,
      state: saved && saved.bindingEpoch !== e.bindingEpoch ? 'stale_binding' as const : 'active' as const
    };
    return { ...policy, policyDigest: digest(policy) };
  }
  async get(actor: Actor, id?: string): Promise<ModelPolicyDTO> {
    if (actor.type === 'operator') actor = await this.owner(actor);
    const e = this.binding(actor, id); await this.verified(actor, e);
    if (actor.type === 'operator') actor = await this.owner(actor);
    return this.policy(this.unchanged(actor, e));
  }
  async put(req: IncomingMessage, actor: Actor, id: string, input: ModelPolicyInput): Promise<ModelPolicyDTO> {
    validate({ type: 'object', additionalProperties: false, required: ['expectedBindingEpoch', 'expectedRevision', 'expectedCatalogDigest', 'orderedProfileIds', 'idempotencyKey'], properties: {
      expectedBindingEpoch: { type: 'integer', minimum: 1 }, expectedRevision: { type: 'integer', minimum: 0 },
      expectedCatalogDigest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      orderedProfileIds: { type: 'array', minItems: 1, maxItems: 8, items: modelProfileSchema.properties.id },
      idempotencyKey: { type: 'string', minLength: 1, maxLength: 128 }
    } }, input);
    actor = await this.owner(actor, req);
    const e = this.binding(actor, id); this.store.writeGroup(actor, e.groupId);
    await this.verified(actor, e);
    actor = await this.owner(actor, req);
    return this.store.command(actor, `model-policy:${id}`, input, () => {
      const current = this.policy(e);
      if (e.bindingEpoch !== input.expectedBindingEpoch) fail(409, 'BINDING_EPOCH_CONFLICT');
      if (current.revision !== input.expectedRevision) fail(409, 'REVISION_CONFLICT');
      if (input.expectedCatalogDigest !== this.catalogDigest) fail(409, 'CATALOG_CONFLICT');
      const profiles = input.orderedProfileIds.map(id => this.catalog.find(p => p.id === id));
      if (profiles.some(p => !p) || new Set(input.orderedProfileIds).size !== profiles.length) fail(422, 'MODEL_PROFILE_INVALID');
      if (new Set(profiles.map(p => p!.backend)).size !== 1) fail(422, 'MIXED_MODEL_BACKEND');
      if (new Set(profiles.map(p => `${p!.backend}:${p!.model}`)).size !== profiles.length) fail(422, 'DUPLICATE_MODEL');
      const fields = { employeeId: id, bindingEpoch: e.bindingEpoch, revision: current.revision + 1, catalogDigest: this.catalogDigest, orderedProfileIds: [...input.orderedProfileIds], profiles: profiles as ModelProfileDescriptor[], source: 'employee_policy' as const, state: 'active' as const };
      const policy = { ...fields, policyDigest: digest(fields) };
      this.store.run('INSERT INTO employee_model_policies VALUES (?,?,?,?,?)', id, policy.revision, e.bindingEpoch, JSON.stringify(policy), this.store.clock());
      return policy;
    }, () => {
      this.unchanged(actor, e); this.store.writeGroup(actor, e.groupId);
      if (e.bindingEpoch !== input.expectedBindingEpoch) fail(409, 'BINDING_EPOCH_CONFLICT');
      if (input.expectedCatalogDigest !== this.catalogDigest) fail(409, 'CATALOG_CONFLICT');
    });
  }
  current(actor: Actor): ModelPolicyDTO {
    const policy = this.policy(this.binding(actor));
    if (policy.state !== 'active') fail(409, 'MODEL_POLICY_STALE_BINDING');
    if (policy.orderedProfileIds.some(id => !this.catalog.some(p => p.id === id))) fail(409, 'MODEL_PROFILE_UNAVAILABLE');
    if (policy.source === 'employee_policy' && policy.profiles.some(p => digest(p) !== digest(this.catalog.find(x => x.id === p.id)))) fail(409, 'MODEL_PROFILE_CHANGED');
    if (new Set(policy.profiles.map(p => p.backend)).size !== 1) fail(409, 'MIXED_MODEL_BACKEND');
    if (new Set(policy.profiles.map(p => `${p.backend}:${p.model}`)).size !== policy.profiles.length) fail(409, 'DUPLICATE_MODEL');
    return policy;
  }
  assertCurrent(actor: Actor, expected: string) {
    if (this.current(actor).policyDigest !== expected) fail(409, 'MODEL_POLICY_CHANGED');
  }
  admission(actor: Actor, id: string): ModelPolicyDTO {
    const row = this.store.get('SELECT * FROM admissions WHERE id=?', id);
    const own = actor.employee;
    if (!row || actor.type !== 'worker' || !own || row.runId !== actor.runId || row.employeeId !== own.employeeId || row.bindingEpoch !== own.bindingEpoch) fail(403, 'ADMISSION_SCOPE_DENIED');
    const data = JSON.parse(row.dataJson);
    if (data.agentId !== actor.id || data.companyId !== own.companyId) fail(403, 'ADMISSION_SCOPE_DENIED');
    const snapshot = this.store.get('SELECT dataJson FROM admission_model_policies WHERE admissionId=?', id);
    if (!snapshot) fail(409, 'MODEL_POLICY_SNAPSHOT_REQUIRED');
    return JSON.parse(snapshot.dataJson);
  }
}
