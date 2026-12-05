// Shared capability catalog. It mirrors what the reviewed runtime policy
// (packages/runtime/src/policy.mjs) actually permits; a blueprint can only
// select from it and cannot add entries. New tools are added here once, for
// every company, after the runtime grants them. The bridge runs research and
// test employees under the read-only research policy with the shell tool
// disabled, so workspace access exists only in development; test-mode
// acceptance is the harness-side artifact check (src/check.mjs).
export const BLUEPRINT_VERSION = 1;
// One employee runs in exactly one mode: the bridge maps each employee key to a
// single role profile. The CEO researches; its planning turns are coordinator
// continuations and are not configured separately.
export const MODES = Object.freeze(['research', 'development', 'test']);
export const CAPABILITIES = Object.freeze({
  web_search: Object.freeze({ modes: Object.freeze(['research']), description: '공개 웹 검색과 페이지 캡처' }),
  workspace_read: Object.freeze({ modes: Object.freeze(['development']), description: '할당된 작업공간 읽기' }),
  workspace_write: Object.freeze({ modes: Object.freeze(['development']), description: '할당된 작업공간 쓰기와 샌드박스 명령' }),
});
// Native roles accepted by hireRequests (packages/bridge/src/result.mjs).
export const STAFF_NATIVE_ROLES = Object.freeze(['cto', 'cmo', 'cfo', 'engineer', 'designer', 'pm', 'qa', 'devops', 'researcher', 'general']);
// Skill limits stay within packages/control-plane/src/skills.ts so an approved
// blueprint never produces skill candidates the store would reject. The whole
// blueprint travels inside the CEO's plan (result.plan is at most 16000
// characters), so initial skills are short; employees refine them later
// through the normal skill proposal flow. Task limits follow the approval
// grant contract (at most 8 development/test tasks).
export const LIMITS = Object.freeze({
  blueprintChars: 12000,
  textBytes: 2000,
  employees: 32,
  skillsPerEmployee: 16,
  skillBodyBytes: 16384,
  skillBodyChars: 4000,
  skillProfileBytes: 65536,
  skillProfileChars: 64000,
  artifacts: 64,
  workflowSteps: 16,
  approvalTasks: 8,
  reviewChecks: 128,
  humanCriteria: 32,
  successCriteria: 20,
  evidence: 100,
  missingCapabilities: 32,
});
export const REVIEW_KINDS = Object.freeze(['exists', 'format', 'derivation', 'evidence_links']);
export const ARTIFACT_FORMATS = Object.freeze(['markdown', 'json', 'text']);
