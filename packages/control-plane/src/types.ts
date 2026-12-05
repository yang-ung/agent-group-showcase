import type { ActiveSkillRevisionDTO } from './skills.ts';
import type { PageBroker } from './capture-broker.ts';
import type { DeliveryConfiguration } from './notification-delivery.ts';
export type ScopeType = 'group' | 'company' | 'employee';
export type Classification = 'observation' | 'inference' | 'proposal' | 'unknown';
export type OperationState = 'queued' | 'applying' | 'applied' | 'verified' | 'unknown_effect' | 'blocked' | 'failed' | 'cancelled';
export interface ControlPlaneOptions {
  automaticExecution?: boolean;
  modelProfiles?: ModelProfileDescriptor[];
  notificationDelivery?: DeliveryConfiguration;
  controllerKeyFile?: string;
  instanceAudience?: string;
  trustedRuntimePolicyDigest?: string;
  agentTemplates?: Record<string, AgentTemplate>;
  canonicalAccountBindings?: Record<string, string>;
  taskProfiles?: Record<string, TaskProfile>;
  captureRoot?: string;
  captureBroker?: PageBroker;
  dbPath: string;
  paperclipBaseUrl: string;
  boardKeyFile?: string;
  workspaceRoot: string;
  port?: number;
  allowedOrigins: string[];
  fetch?: typeof globalThis.fetch;
  clock?: () => number;
  freshnessMs?: number;
  reconcileIntervalMs?: number;
  nativeTimeoutMs?: number;
}
export interface ModelProfileDescriptor {
  id: string;
  label: string;
  backend: 'chatgpt' | 'freellmapi';
  model: string;
}
export interface ModelPolicyDTO {
  employeeId: string;
  bindingEpoch: number;
  revision: number;
  catalogDigest: string;
  policyDigest: string;
  orderedProfileIds: string[];
  profiles: ModelProfileDescriptor[];
  source: 'employee_policy' | 'service_fixed_default';
  state: 'active' | 'stale_binding';
}
export interface ModelPolicyInput {
  expectedBindingEpoch: number;
  expectedRevision: number;
  expectedCatalogDigest: string;
  orderedProfileIds: string[];
  idempotencyKey: string;
}
export interface EvidenceDTO {
  captureId?: string;
  verificationState?: 'supplied_unverified' | 'controller_tool_observed' | 'full_page_capture';
  provenance?: 'supplied' | 'search_snippet' | 'page_metadata' | 'full_page_capture';
  runtimeDigest?: string;
  metadataDigest?: string;
  controllerRecordedAt?: string;
  id?: string;
  source: string;
  url?: string;
  observedAt: string;
  version: string;
  snapshotDigest: string;
  conflict?: boolean;
}
export interface GroupDTO {
  id: string;
  name: string;
  ownerUserId: string;
  revision: number;
  createdAt: string;
}
export interface CompanyDTO {
  enabled: boolean;
  groupId: string;
  paperclipCompanyId: string;
  kind: 'game' | 'web' | 'content' | 'common';
  revision: number;
}
export interface EmployeeDTO {
  employeeId: string;
  bindingEpoch: number;
  humanAppointed: boolean;
  agentId: string;
  companyId: string;
  groupId: string;
  employeeKey: string;
  roleClass: 'ceo' | 'staff' | 'secretary';
}
export interface OperationDTO {
  approvalBindingId?: string;
  id: string;
  kind: string;
  groupId: string;
  actorType: 'operator' | 'worker';
  actorId: string;
  state: OperationState;
  attempts: number;
  nativeRefs: {
    agentId?: string;
    runId?: string;
    companyId?: string;
    routineId?: string;
    triggerId?: string;
    issueId?: string;
    approvalId?: string;
  };
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
  url: string;
}
export interface WorkerHireOperationDTO extends OperationDTO {
  observation?: 'already_present';
  employeeId?: string;
  bindingEpoch?: number;
}
export interface RevisionDTO {
  id: string;
  documentId: string;
  parentRevisionId: string | null;
  body: string;
  classification: Classification;
  digest: string;
  evidence: EvidenceDTO[];
  authorType: 'operator' | 'worker';
  authorId: string;
  createdAt: string;
}
export interface MemoryDTO {
  id: string;
  groupId: string;
  scopeType: ScopeType;
  scopeId: string;
  shared: boolean;
  currentRevisionId: string;
  revision: RevisionDTO;
}
export interface GateDTO {
  evidenceCoverageComplete: boolean;
  claimVerification: 'unverified';
  unverified: string[];
  observedCoverage: string[];
  supported: boolean;
  missing: string[];
  conflict: string[];
  stale: string[];
  freshnessMs: number;
}
export interface ReportDTO {
  id: string;
  groupId: string;
  companyId: string | null;
  agentId: string | null;
  nativeRunId: string | null;
  documentId: string;
  revisionId: string;
  revisionDigest: string;
  claims: {
    key: string;
    evidenceIds: string[];
  }[];
  gate: GateDTO;
  recommendation: string;
  recommendationClassification: 'proposal';
  createdAt: string;
}
export interface CapacityDTO {
  allowedModes: ExecutionMode[];
  discoveryBudgetUnits: number;
  groupId: string;
  accountRef: string;
  maxSlots: number | null;
  periodBudgetUnits: number;
  periodKey: string;
  unit: 'subscription_job' | 'usd_micros';
  revision: number;
}
export interface ReservationDTO {
  id: string;
  groupId: string;
  accountRef: string;
  companyId: string;
  agentId: string;
  units: number;
  actualUnits: number | null;
  unit: 'subscription_job' | 'usd_micros';
  periodKey: string;
  operationId: string | null;
  state: 'held' | 'running' | 'settled';
  nativeRunId: string | null;
  createdAt: string;
}
export interface ApprovalDTO {
  scope: ApprovalScopeDTO | null;
  humanReceipt: HumanReceiptDTO | null;
  revoked: boolean;
  id: string;
  groupId: string;
  companyId: string;
  issueId: string;
  operationId: string;
  action: string;
  target: string;
  artifactDigest: string;
  policyDigest: string;
  /** Legacy immutable payload metadata, not an approval deadline. */
  expiresAt: string;
  targetDigest: string;
  nativeApprovalId: string | null;
  nativeStatus: string | null;
  decidedByUserId: string | null;
  authorityVerified: boolean;
  effect: 'blocked';
  reason: string;
}
export interface NotificationDTO {
  id: string;
  groupId: string;
  eventKind: 'approval' | 'failure' | 'report_completed' | 'share_requested';
  sourceRef: string;
  recipientUserId: string;
  channel: 'in_app';
  acknowledged: boolean;
  createdAt: string;
}
export interface Envelope<T> {
  data: T;
  version: 1;
  observedAt: string;
  operationId?: string;
  nativeRefs?: OperationDTO['nativeRefs'];
}
export type WorkerPurposeDTO = {verification:'CORE_VERIFIED';kind:'post_qa_summary';bindingId:string;operationId:string} | {verification:'CORE_VERIFIED';kind:'coordinator_continuation';operationId:string;sourceRunId:string;cycleRootRunId:string;followup:number};
export interface Actor {
  workerPurpose?: WorkerPurposeDTO;
  type: 'operator' | 'worker';
  id: string;
  companyIds: string[];
  writableCompanyIds?: string[];
  isInstanceAdmin?: boolean;
  nativeRole?: string;
  historicalStopOnly?: boolean;
  continuation?: {
    bindingId: string;
    operationId: string;
  };
  nativeRun?: any;
  nativeIssue?: any;
  memberships?: {
    companyId: string;
    status: string;
    membershipRole: string;
  }[];
  credential: {
    cookie?: string;
    bearer?: string;
    runId?: string;
  };
  name?: string | null;
  employee?: EmployeeDTO;
  runId?: string;
}
export type ExecutionMode = 'research' | 'planning' | 'development' | 'test';
export interface ApprovalScopeDTO {
  companyId: string;
  projectId: string;
  workspaceRoot: string;
  planDocumentKey: 'plan';
  planRevisionId: string;
  planDigest: string;
  taskIssueIds?: string[];
  taskGrants?: TaskGrantDTO[];
  allowedModes: ('development' | 'test')[];
  providerAccountRef: string;
  unitBudget: number;
}
export interface HumanReceiptDTO {
  id: string;
  operationId: string;
  actorUserId: string;
  audience: string;
  nonce: string;
  inputDigest: string;
  targetDigest: string;
  decision: 'approve' | 'reject';
  state: 'HUMAN_INTENT_RECORDED' | 'NATIVE_CONFIRMED' | 'AUTHORIZED' | 'rejected' | 'reconciling' | 'blocked';
  createdAt: string;
}
export interface SourceRecordDTO {
  sourceKind: 'search_snippet' | 'page_metadata';
  url: string;
  title: string;
  domain: string;
  refId: string;
  snippet: string;
  itemId: string;
  action: 'search' | 'open_page';
  recordedAt: string;
  runId: string;
  threadId: string;
  sha256: string;
}
export interface SourceCaptureDTO {
  id: string;
  admissionId: string;
  employeeId: string;
  companyId: string;
  source: SourceRecordDTO;
  runtimeDigest: string;
  metadataDigest: string;
  controllerRecordedAt: string;
  verificationState: 'controller_tool_observed';
  fullPageCaptured: false;
  conflictState: 'unassessed' | 'potential_conflict';
}
export interface AdmissionDTO {
  admissionId: string;
  reservationId: string;
  state: 'admitted' | 'running' | 'succeeded' | 'failed' | 'blocked' | 'timed_out' | 'cancelled' | 'reconciling';
  mode: ExecutionMode;
  runId: string;
  agentId: string;
  companyId: string;
  issueId: string;
  employeeId: string;
  bindingEpoch: number;
  attempt: number;
  fencingToken: string;
  instanceAudience: string;
  planDigest: string | null;
  workspaceDigest: string;
  promptDigest: string;
  memoryDigest: string;
  runtimePolicyDigest: string;
  skillDigest: string;
  skillRevisionIds: string[];
  manifestDigest: string;
  expiresAt: string;
  providerSlotState: 'held' | 'running' | 'settled';
  workspaceLockState: 'held' | 'released' | 'reconciling';
}
export interface ControllerFinishDTO {
  attempt: number;
  fencingToken: string;
  status: 'succeeded' | 'failed' | 'blocked' | 'timed_out' | 'cancelled';
  controllerObservedStopped: boolean;
  providerStopped: boolean;
  processCleanup: {
    status: 'verified_scoped' | 'unconfirmed';
    unresolvedObservedPids: number[];
  };
  actualUnits: number;
  usage?: {
    input_tokens: number;
    cached_input_tokens: number;
    output_tokens: number;
  };
  artifactRefs?: {
    path: string;
    digest: string;
  }[];
  resultDigest?: string;
  idempotencyKey: string;
}
export interface AgentTemplate {
  adapterType: 'process';
  adapterConfig: {
    command: string;
    args?: string[];
    cwd?: string;
    timeoutSec?: number;
    graceSec?: number;
  };
  providerAccountRef: string;
  unitBudget: number;
}
export interface SessionDTO {
  user: {
    id: string;
    name: string | null;
  };
  memberships: {
    companyId: string;
    status: 'active';
    membershipRole: string;
  }[];
  groups: GroupDTO[];
  writableCompanyIds: string[];
  isInstanceAdmin: boolean;
  instanceAudience: string;
  csrfToken: string;
}
export interface AdmissionRequestDTO {
  mode: ExecutionMode;
  issueId: string;
  approvalBindingId?: string;
  workspacePath: string;
  prompt: string;
  memoryRevisionIds: string[];
  providerAccountRef: string;
  estimatedUnits: number;
  runtimePolicyDigest: string;
  idempotencyKey: string;
}
export interface StaffingPolicyDTO {
  companyId: string;
  maxStaff: number;
  allowedTemplateIds: string[];
  enabled: boolean;
  revision: number;
}
export interface NativeContextDTO {
  coordinatorOperationId?: string;
  coordinatorSourceRunId?: string;
  coordinatorCycleRootRunId?: string;
  coordinatorFollowup?: number;
  source?: 'execution.reconciled';
  previousRunId?: string;
  recoveryActionId?: string;
  retryOfRunId?: string;
  forceFreshSession?: true;
  continuationKind?: 'post_qa_summary';
  summaryBindingId?: string;
  issueId: string;
  conversationMode?: boolean;
  conversationSessionGeneration?: number;
  wakeCommentId?: string;
  commentId?: string;
  wakeCommentIds?: string[];
  conversationReplyBoundaryCommentId?: string;
  conversationReplayThroughCommentId?: string;
}
export interface TaskProfile {
  projectId: string;
  workspacePath: string;
  providerAccountRef: string;
  runtimePolicyDigest: string;
  maxAttempts: number;
  maxTasksPerPlan: number;
  coordinatorEmployeeIds?: string[];
}
export interface TaskGrantDTO {
  issueId: string;
  employeeId: string;
  bindingEpoch: number;
  mode: 'development' | 'test';
  dependsOnIssueId?: string;
  maxAttempts: number;
}
export interface RepairFeedback {
  sourceKind: 'native_qa_failure_report';
  qaIssueId: string;
  qaRunId: string;
  qaAdmissionId: string;
  revisionId: string;
  digest: string;
  body: string;
  observedAt: string;
}
export interface TaskContextDTO {
  repairFeedback: RepairFeedback | null;
  issueId: string;
  mode: ExecutionMode;
  projectId: string;
  workspacePath: string;
  providerAccountRef: string;
  runtimePolicyDigest: string;
  approvalBindingId: string | null;
  dispatchState: 'held' | 'ready' | 'waking' | 'awaiting_run' | 'running' | 'completed' | 'blocked' | 'unknown_effect';
  maxAttempts: number;
  attempt: number;
}
export interface PageCaptureDTO {
  id: string;
  admissionId: string;
  employeeId: string;
  companyId: string;
  sourceKind: 'full_page_capture';
  originalUrl: string;
  finalUrl: string;
  httpStatus: number;
  fetchedAt: string;
  contentSha256: string;
  excerpt: string;
  /** Absent only on historical legacy_raw_prefix records; getters never backfill. */
  excerptDerivation?: import('./capture-text.ts').ExcerptDerivation;
  provenance: 'trusted_public_http';
  claimVerification: 'unverified';
}
export interface CoordinatorSnapshotDTO {
  observedAt: string; runId: string; employeeId: string; bindingEpoch: number; agentId: string;
  adapterProfileDigest: string; taskProfileDigest: string; policy: StaffingPolicyDTO | null;
  nativeStaffCount: number; reservedStaffCount: number;
  roster: Array<EmployeeDTO & {nativeRole: string | null; nativeStatus: string | null; provenance: {operationId: string; templateId: string; templateDigest: string; adapterProfileDigest: string; role: string} | null}>;
  pendingHires: Array<{employeeKey: string; operationId: string; state: OperationState; templateId: string; role: string}>;
  researchReport: ReportDTO | null;
  planning: {kind: 'initial' | 'continuation' | 'native_recovery' | 'research_recovery'; cycleRootRunId: string; sourceRunId: string | null; operationId: string | null; followups: number; maxFollowups: 2};
}
export interface CoordinatorTaskOperationDTO {title: string; text: string; profileDigest: string; requesterEmployeeId: string; requesterEpoch: number; parentIssueId: string; operationId: string; issueId: string | null; employeeId: string; bindingEpoch: number; agentId: string; mode: 'development' | 'test'; dispatchState: string; operationState: OperationState; errorCode: string | null;}
export interface ApprovalEventAcknowledgementDTO {
  kind: 'approved_plan_acknowledgement'; nativeApprovalId: string; approvalBindingId: string; primaryIssueId: string; companyId: string; agentId: string; runId: string; humanReceiptId: string; planRevisionId: string; planDigest: string; taskIssueIds: string[]; executionState: 'existing_approved_plan';
}
export type WorkerPlanContextDTO = PlanContextDTO | ApprovalEventAcknowledgementDTO;
export interface PlanContextDTO {
  coordinator: CoordinatorSnapshotDTO | null;
  taskOperations: CoordinatorTaskOperationDTO[];
  primaryIssueId: string;
  companyId: string;
  projectId: string;
  workspacePath: string;
  providerAccountRef: string;
  runtimePolicyDigest: string;
  planDocument: {
    key: 'plan';
    revisionId: string;
    digest: string;
  } | null;
  taskIssueIds: string[];
  taskGrants: TaskGrantDTO[];
  readyForApproval: boolean;
  blockedReasons: string[];
  completionSummary: CompletionSummaryDTO | null;
}
export interface CompletionSummaryDTO {
  bindingId: string;
  complete: boolean;
  taskReports: {
    issueId: string;
    mode: 'development' | 'test';
    revisionId: string;
    digest: string;
  }[];
  continuationState: 'not_scheduled' | 'queued' | 'waking' | 'running' | 'completed' | 'blocked' | 'unknown_effect';
}
export interface WorkerContextDTO extends EmployeeDTO {
  workerPurpose?: WorkerPurposeDTO;
  runId: string;
  nativeContext?: NativeContextDTO;
  activeSkillRevisions: ActiveSkillRevisionDTO[];
  memoryScopes: {
    scopeType: ScopeType;
    scopeId: string;
  }[];
  execution: 'unavailable';
  extraSpendAllowed: false;
}
export interface SkillProfileDTO {
  active: ActiveSkillRevisionDTO[];
  history: import('./skills.ts').SkillRevisionDTO[];
}
export interface SecretaryPolicyDTO {
  employeeId: string;
  companyIds: string[];
  requestCompanyIds: string[];
  enabled: boolean;
  revision: number;
}

export interface DailyReportCollectionDTO {
  kind: 'agents' | 'issues' | 'runs';
  completeness: 'observed_subset' | 'unknown';
  currentStatusCounts: {status: string; count: number}[] | null;
  sources: {nativeId: string; revision: string | null; status: string | null; updatedAt: string | null; observedAt: string; hash: string}[];
  activity: {nativeId: string; kind: 'created' | 'updated' | 'started' | 'finished'; timestamp: string; sourceHash: string}[];
  unknowns: string[];
}
export interface DailyReportSnapshotDTO {
  version: 1;
  id: string;
  digest: string;
  routineId: string;
  registrationOperationId: string;
  routineRunId: string;
  nativeIssueId: string;
  companyId: string;
  employeeId: string;
  bindingEpoch: number;
  window: {start: string; end: string; timezone: string};
  controllerAsOf: string;
  authority: {companyIds: string[]; policyDigest: string | null; scopeDigest: string};
  companies: {companyId: string; observedAt: string; collections: DailyReportCollectionDTO[]}[];
  sharedRevisions: {documentId: string; revisionId: string; digest: string}[];
  unknowns: string[];
}
