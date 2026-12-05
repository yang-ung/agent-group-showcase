import { ARTIFACT_FORMATS, BLUEPRINT_VERSION, CAPABILITIES, LIMITS, MODES, REVIEW_KINDS, STAFF_NATIVE_ROLES } from './catalog.mjs';
import { placeholders, validPattern } from './paths.mjs';

// Validates a CEO-proposed company blueprint. It reports every problem it can
// find so the CEO can revise in one round; it never grants authority. Template
// existence, staffing limits and budgets are checked again when applied.
// Browser-safe: no Node built-ins, so the dashboard reuses the same rules.
const KEY = /^[a-z0-9][a-z0-9-]{0,47}$/;
const COMPANY_KEY = /^[a-z][a-z0-9-]{1,23}$/;
const SKILL_KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const TEMPLATE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const CAPABILITY_NAME = /^[a-z][a-z0-9_]{0,47}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const encoder = new TextEncoder();
const bytes = s => encoder.encode(s).length;
const arr = x => Array.isArray(x) ? x : [];

// The control plane binds employee keys group-wide, so blueprint keys are
// namespaced by the company key.
export function employeeKeyFor(blueprint, key) { return `${blueprint.companyKey}-${key}`; }

export function validateBlueprint(input) {
  const errors = [];
  const err = (path, code) => errors.push({ path, code });
  if (!shape(input, ['version', 'companyKey', 'purpose', 'employees', 'artifacts', 'workflow', 'review', 'missingCapabilities'], '', err)) return result(errors);
  if (input.version !== BLUEPRINT_VERSION) err('version', 'UNSUPPORTED_VERSION');
  try { if (JSON.stringify(input).length > LIMITS.blueprintChars) err('', 'BLUEPRINT_TOO_LARGE'); } catch { err('', 'INVALID_OBJECT'); }
  if (typeof input.companyKey !== 'string' || !COMPANY_KEY.test(input.companyKey)) err('companyKey', 'INVALID_KEY');

  if (shape(input.purpose, ['goal', 'audience', 'successCriteria', 'evidenceCaptureIds'], 'purpose', err)) {
    text(input.purpose.goal, 'purpose.goal', err);
    text(input.purpose.audience, 'purpose.audience', err);
    list(input.purpose.successCriteria, 'purpose.successCriteria', 1, LIMITS.successCriteria, err)?.forEach((c, i) => text(c, `purpose.successCriteria[${i}]`, err));
    const ids = list(input.purpose.evidenceCaptureIds, 'purpose.evidenceCaptureIds', 0, LIMITS.evidence, err);
    ids?.forEach((id, i) => { if (typeof id !== 'string' || !UUID.test(id)) err(`purpose.evidenceCaptureIds[${i}]`, 'INVALID_CAPTURE_ID'); });
    if (ids && new Set(ids).size !== ids.length) err('purpose.evidenceCaptureIds', 'DUPLICATE');
  }

  const employees = new Map();
  list(input.employees, 'employees', 1, LIMITS.employees, err)?.forEach((e, i) => {
    const p = `employees[${i}]`;
    if (!shape(e, ['key', 'title', 'roleClass', 'nativeRole', 'templateId', 'mode', 'capabilities', 'skills'], p, err)) return;
    if (typeof e.key !== 'string' || !KEY.test(e.key)) err(`${p}.key`, 'INVALID_KEY');
    else if (employees.has(e.key)) err(`${p}.key`, 'DUPLICATE');
    else employees.set(e.key, e);
    text(e.title, `${p}.title`, err, 120);
    if (e.roleClass === 'ceo') {
      if (e.nativeRole !== 'ceo') err(`${p}.nativeRole`, 'CEO_NATIVE_ROLE');
      if (e.templateId !== null) err(`${p}.templateId`, 'CEO_NOT_HIRED');
      if (e.mode !== 'research') err(`${p}.mode`, 'CEO_READ_ONLY');
    } else if (e.roleClass === 'staff') {
      if (!STAFF_NATIVE_ROLES.includes(e.nativeRole)) err(`${p}.nativeRole`, 'INVALID_NATIVE_ROLE');
      if (typeof e.templateId !== 'string' || !TEMPLATE_ID.test(e.templateId)) err(`${p}.templateId`, 'INVALID_TEMPLATE_ID');
    } else err(`${p}.roleClass`, 'INVALID_ROLE_CLASS');
    if (!MODES.includes(e.mode)) err(`${p}.mode`, 'UNKNOWN_MODE');
    list(e.capabilities, `${p}.capabilities`, 0, Object.keys(CAPABILITIES).length, err)?.forEach((c, j) => {
      if (!Object.hasOwn(CAPABILITIES, c)) err(`${p}.capabilities[${j}]`, 'UNKNOWN_CAPABILITY');
      else if (!CAPABILITIES[c].modes.includes(e.mode)) err(`${p}.capabilities[${j}]`, 'CAPABILITY_MODE_MISMATCH');
    });
    if (new Set(arr(e.capabilities)).size !== arr(e.capabilities).length) err(`${p}.capabilities`, 'DUPLICATE');
    const skills = list(e.skills, `${p}.skills`, 0, LIMITS.skillsPerEmployee, err) ?? [];
    let totalBytes = 0, totalChars = 0;
    const skillKeys = new Set();
    skills.forEach((s, j) => {
      const q = `${p}.skills[${j}]`;
      if (!shape(s, ['key', 'body'], q, err)) return;
      if (typeof s.key !== 'string' || !SKILL_KEY.test(s.key)) err(`${q}.key`, 'INVALID_SKILL_KEY');
      else if (skillKeys.has(s.key)) err(`${q}.key`, 'DUPLICATE');
      else skillKeys.add(s.key);
      if (text(s.body, `${q}.body`, err, LIMITS.skillBodyBytes, LIMITS.skillBodyChars)) { totalBytes += bytes(s.body); totalChars += s.body.length; }
    });
    if (totalBytes > LIMITS.skillProfileBytes || totalChars > LIMITS.skillProfileChars) err(`${p}.skills`, 'SKILL_PROFILE_LIMIT');
  });
  if ([...employees.values()].filter(e => e.roleClass === 'ceo').length !== 1) err('employees', 'EXACTLY_ONE_CEO');

  const artifacts = new Map();
  list(input.artifacts, 'artifacts', 0, LIMITS.artifacts, err)?.forEach((a, i) => {
    const p = `artifacts[${i}]`;
    if (!shape(a, ['path', 'format', 'description', 'producedBy', 'derivedFrom'], p, err)) return;
    if (!validPattern(a.path)) err(`${p}.path`, 'INVALID_PATH');
    else if (artifacts.has(a.path)) err(`${p}.path`, 'DUPLICATE');
    else artifacts.set(a.path, a);
    if (!ARTIFACT_FORMATS.includes(a.format)) err(`${p}.format`, 'UNKNOWN_FORMAT');
    text(a.description, `${p}.description`, err);
    const producer = employees.get(a.producedBy);
    if (!producer) err(`${p}.producedBy`, 'UNKNOWN_EMPLOYEE');
    else if (producer.mode !== 'development') err(`${p}.producedBy`, 'ONLY_DEVELOPMENT_WRITES');
    list(a.derivedFrom, `${p}.derivedFrom`, 0, LIMITS.artifacts, err);
  });
  for (const [path, a] of artifacts) arr(a.derivedFrom).forEach((d, j) => {
    const q = `artifacts[${path}].derivedFrom[${j}]`;
    if (!artifacts.has(d)) err(q, 'UNKNOWN_ARTIFACT');
    else if (d === path) err(q, 'SELF_REFERENCE');
    else if (!placeholders(d).every(n => placeholders(path).includes(n))) err(q, 'PLACEHOLDER_MISMATCH');
  });
  if (cyclic([...artifacts.keys()], k => arr(artifacts.get(k).derivedFrom).filter(d => artifacts.has(d)))) err('artifacts', 'DERIVATION_CYCLE');

  const steps = new Map();
  list(input.workflow, 'workflow', 1, LIMITS.workflowSteps, err)?.forEach((s, i) => {
    const p = `workflow[${i}]`;
    if (!shape(s, ['id', 'employee', 'dependsOn', 'produces'], p, err)) return;
    if (typeof s.id !== 'string' || !KEY.test(s.id)) err(`${p}.id`, 'INVALID_KEY');
    else if (steps.has(s.id)) err(`${p}.id`, 'DUPLICATE');
    else steps.set(s.id, s);
    const e = employees.get(s.employee);
    if (!e) err(`${p}.employee`, 'UNKNOWN_EMPLOYEE');
    else if (e.roleClass === 'ceo') err(`${p}.employee`, 'CEO_COORDINATES_ONLY');
    list(s.dependsOn, `${p}.dependsOn`, 0, LIMITS.workflowSteps, err);
    list(s.produces, `${p}.produces`, 0, LIMITS.artifacts, err)?.forEach((path, j) => {
      const a = artifacts.get(path);
      if (!a) err(`${p}.produces[${j}]`, 'UNKNOWN_ARTIFACT');
      else if (a.producedBy !== s.employee) err(`${p}.produces[${j}]`, 'PRODUCER_MISMATCH');
    });
  });
  const modeOf = id => employees.get(steps.get(id)?.employee)?.mode;
  for (const [id, s] of steps) arr(s.dependsOn).forEach((d, j) => {
    const q = `workflow[${id}].dependsOn[${j}]`;
    if (!steps.has(d)) return err(q, 'UNKNOWN_STEP');
    // Research is discovery work before approval; approved development runs
    // before independent QA. Both orderings follow the existing task grants.
    if (modeOf(id) === 'research' && modeOf(d) !== 'research') err(q, 'RESEARCH_AFTER_APPROVAL');
    if (modeOf(id) === 'development' && modeOf(d) === 'test') err(q, 'TEST_BEFORE_DEVELOPMENT');
  });
  if (cyclic([...steps.keys()], k => arr(steps.get(k).dependsOn).filter(d => steps.has(d)))) err('workflow', 'DEPENDENCY_CYCLE');
  const approved = [...steps.keys()].filter(id => ['development', 'test'].includes(modeOf(id)));
  if (approved.length > LIMITS.approvalTasks) err('workflow', 'APPROVAL_TASK_LIMIT');
  if (artifacts.size && !approved.some(id => modeOf(id) === 'test')) err('workflow', 'TEST_STEP_REQUIRED');
  if (artifacts.size && !approved.some(id => modeOf(id) === 'development')) err('workflow', 'DEVELOPMENT_STEP_REQUIRED');
  const produced = new Map();
  for (const s of steps.values()) for (const path of arr(s.produces)) if (artifacts.has(path)) {
    if (produced.has(path)) err(`artifacts[${path}]`, 'PRODUCED_TWICE');
    produced.set(path, s.id);
  }
  for (const path of artifacts.keys()) if (!produced.has(path)) err(`artifacts[${path}]`, 'NOT_PRODUCED');
  // An artifact's sources must be produced by a step it (transitively) depends on.
  for (const s of steps.values()) for (const path of arr(s.produces)) {
    const before = ancestors(s.id, steps);
    for (const d of arr(artifacts.get(path)?.derivedFrom)) {
      const src = produced.get(d);
      if (src && src !== s.id && !before.has(src)) err(`workflow[${s.id}]`, 'SOURCE_NOT_UPSTREAM');
    }
  }

  if (shape(input.review, ['automatic', 'human'], 'review', err)) {
    const ids = new Set();
    list(input.review.automatic, 'review.automatic', 0, LIMITS.reviewChecks, err)?.forEach((c, i) => {
      const p = `review.automatic[${i}]`;
      if (!shape(c, ['id', 'kind', 'artifact'], p, err)) return;
      if (typeof c.id !== 'string' || !KEY.test(c.id)) err(`${p}.id`, 'INVALID_KEY');
      else if (ids.has(c.id)) err(`${p}.id`, 'DUPLICATE');
      else ids.add(c.id);
      if (!REVIEW_KINDS.includes(c.kind)) err(`${p}.kind`, 'UNKNOWN_REVIEW_KIND');
      const a = artifacts.get(c.artifact);
      if (!a) err(`${p}.artifact`, 'UNKNOWN_ARTIFACT');
      else if (c.kind === 'derivation' && !arr(a.derivedFrom).length) err(`${p}.artifact`, 'NOT_DERIVED');
    });
    list(input.review.human, 'review.human', 0, LIMITS.humanCriteria, err)?.forEach((h, i) => text(h, `review.human[${i}]`, err));
  }

  const missing = new Set();
  list(input.missingCapabilities, 'missingCapabilities', 0, LIMITS.missingCapabilities, err)?.forEach((m, i) => {
    const p = `missingCapabilities[${i}]`;
    if (!shape(m, ['name', 'reason', 'neededBy'], p, err)) return;
    if (typeof m.name !== 'string' || !CAPABILITY_NAME.test(m.name)) err(`${p}.name`, 'INVALID_KEY');
    else if (Object.hasOwn(CAPABILITIES, m.name)) err(`${p}.name`, 'ALREADY_AVAILABLE');
    else if (missing.has(m.name)) err(`${p}.name`, 'DUPLICATE');
    else missing.add(m.name);
    text(m.reason, `${p}.reason`, err);
    list(m.neededBy, `${p}.neededBy`, 1, LIMITS.employees, err)?.forEach((k, j) => { if (!employees.has(k)) err(`${p}.neededBy[${j}]`, 'UNKNOWN_EMPLOYEE'); });
  });
  return result(errors);
}

// Canonical JSON (sorted keys) for digests computed by callers.
export function canonical(value) { return JSON.stringify(sort(value)); }

function result(errors) { return { ok: errors.length === 0, errors }; }
function shape(value, keys, path, err) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { err(path || '$', 'INVALID_OBJECT'); return false; }
  let ok = true;
  for (const k of Object.keys(value)) if (!keys.includes(k)) { err(join(path, k), 'UNKNOWN_FIELD'); ok = false; }
  for (const k of keys) if (!Object.hasOwn(value, k)) { err(join(path, k), 'MISSING_FIELD'); ok = false; }
  return ok;
}
function text(value, path, err, maxBytes = LIMITS.textBytes, maxChars = Infinity) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') || value.length > maxChars || bytes(value) > maxBytes) { err(path, 'INVALID_TEXT'); return false; }
  return true;
}
function list(value, path, min, max, err) {
  if (!Array.isArray(value) || value.length < min || value.length > max) { err(path, 'INVALID_LIST'); return null; }
  return value;
}
function cyclic(nodes, next) {
  const state = new Map();
  const visit = n => {
    if (state.get(n) === 1) return true;
    if (state.get(n) === 2) return false;
    state.set(n, 1);
    if (next(n).some(visit)) return true;
    state.set(n, 2);
    return false;
  };
  return nodes.some(visit);
}
function ancestors(id, steps) {
  const seen = new Set(), stack = [...arr(steps.get(id)?.dependsOn)];
  while (stack.length) {
    const d = stack.pop();
    if (seen.has(d) || !steps.has(d)) continue;
    seen.add(d);
    stack.push(...arr(steps.get(d).dependsOn));
  }
  return seen;
}
function join(path, key) { return path ? `${path}.${key}` : key; }
function sort(x) {
  if (Array.isArray(x)) return x.map(sort);
  if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map(k => [k, sort(x[k])]));
  return x;
}
