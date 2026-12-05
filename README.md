# Agent Group — Approval-gated AI team orchestration

**Portfolio source snapshot** of an independently developed Mac-based system for organizing AI teams for software, games, and creative production.

The architecture separates a control plane, execution bridge, agent runtime, company blueprint validation, and management dashboard. Humans retain authority over major decisions, additional spending, and deployments.

## Design highlights

- A typed company blueprint describes goals, roles, capabilities, workflow, deliverables, and acceptance criteria.
- Blueprint validation reports policy and structural violations without granting authority.
- The control plane models staffing capacity, model policy, and domain contracts.
- Operational reviews distinguish completed checks from successful real-world outcomes.

## Selected source

| Area | Source |
| --- | --- |
| Blueprint validation | [`validate.mjs`](packages/blueprint/src/validate.mjs) |
| Capability catalogue and paths | [`catalog.mjs`](packages/blueprint/src/catalog.mjs), [`paths.mjs`](packages/blueprint/src/paths.mjs) |
| Synthetic blueprint fixture | [`fixture.mjs`](packages/blueprint/test/fixture.mjs) |
| Domain contracts and types | [`domain.ts`](packages/control-plane/src/domain.ts), [`types.ts`](packages/control-plane/src/types.ts) |
| Capacity and model policy | [`capacity.ts`](packages/control-plane/src/capacity.ts), [`model-policy.ts`](packages/control-plane/src/model-policy.ts) |

The private full project integrates a separate execution bridge, runtime, dashboard, and an external open-source orchestration component. This public snapshot intentionally omits operational records, real account details, execution traces, third-party dependencies, and historical commits. Some source modules import omitted components. It is not a standalone distribution; end-to-end autonomous business operation has not been established.

## Future direction

Improve bounded model-based execution and verifiable task completion while preserving explicit approval and budget controls.
