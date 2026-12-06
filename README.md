# Agent Group

Agent Group checks whether an AI team's proposed workflow gives each employee the right tools and puts source material in place before anyone needs it.

![Terminal recording showing the trail-guide plan fail with SOURCE_NOT_UPSTREAM, then pass after its summary depends on the manuscript.](docs/media/blueprint-validation.gif)

**Stack** · JavaScript ES modules for blueprint validation, Node.js for the offline demo, and TypeScript with SQLite-backed policies in the control-plane excerpts.

## What It Does

A blueprint describes who will do the work, what each step will produce, and how the result will be reviewed. A developer or team operator can submit the whole proposal to `validateBlueprint` and get a list of fields to revise. The validator works in memory. A passing plan still needs a separate decision about approval, staffing and capacity.

## Why I Built It

A plan can sound sensible in prose and still schedule work in the wrong order. Take an editor who commissions a trail guide and a one-page handout. “Write the summary after research” sounds reasonable until the editor asks which manuscript the summary will use. Agent Group makes the editor's expectation explicit. The summary names its source, and its writing step depends on the step that produces that source. The validator checks that these declarations agree.

## Key Features

- **Role and tool checks.** Each employee has one mode. The catalogue allows web search in research mode and workspace writes in development mode. A proposal can record a missing capability for review. [Capability catalogue](packages/blueprint/src/catalog.mjs)
- **Artifact ownership.** Each declared output needs a producing workflow step. The validator checks that the step belongs to the named producer and flags duplicate production. [Validator](packages/blueprint/src/validate.mjs)
- **Dependency and lineage checks.** Workflow dependencies and artifact derivations each form a graph. The validator detects cycles and checks whether a source produced by another step is upstream of its consumer. [Workflow fixture](packages/blueprint/test/fixture.mjs)
- **Review criteria.** The plan can name machine-checkable conditions such as file format and derivation alongside questions for a human reader, such as whether a summary preserves the source's meaning. [Review example](packages/blueprint/test/fixture.mjs)

## Demo

The recording above replays a real local terminal session with synthetic input and networking disabled. The writer's `write-summary` step first depends directly on `research`. Both the manuscript and summary could then start after research, so the validator returns `SOURCE_NOT_UPSTREAM` at `workflow[write-summary]`. Changing the dependency to `write-master` puts the manuscript upstream. The same validator returns `ok: true` and an empty error list.

### Run it locally

From the repository root, run the commands separately with Node.js. The example uses only files in this snapshot and needs no package installation, account or service.

```sh
node docs/check-summary.mjs research
node docs/check-summary.mjs write-master
```

The first command exits with status 1 and the second with status 0. The argument changes one dependency in a fresh copy of the fixture. Neither command writes the guide or starts an employee. [Demo source](docs/check-summary.mjs)

## Architecture

```mermaid
flowchart TD
    P["Proposed company blueprint"] --> V["validateBlueprint"]
    C["Capability catalogue and limits"] --> V
    F["Artifact path rules"] --> V
    V --> E["Index employees and match tools to modes"]
    E --> A["Index artifacts, producers and source files"]
    A --> W["Index workflow steps and their dependencies"]
    W --> D["Check source producers against upstream steps"]
    D --> R["Check review criteria and missing tool requests"]
    R --> O["Return ok and field-level errors"]
```

In the wider system, a model can propose the plan. The dashboard reads a stored plan revision and its approval state, and the bridge handles execution work. Those services sit outside this snapshot. Everything shown in the recording, including the error path, comes from ordinary JavaScript.

## Technical Highlights

- Source paths can contain placeholders such as `topics/{topic}/master.md`. Every placeholder a source needs must also occur in the derived path. The path matcher checks that repeated placeholders bind to the same value. [Path helpers](packages/blueprint/src/paths.mjs) · [Validator](packages/blueprint/src/validate.mjs)
- The control-plane excerpts show how a later decision uses persistent state. Capacity reservations consider the provider account and outstanding holds. Employee model-policy changes check a revision before saving. These excerpts were inspected separately from the demo. [Capacity](packages/control-plane/src/capacity.ts) · [Model policy](packages/control-plane/src/model-policy.ts)
- A related project, R2Studio, also models human review. Its public schema records a gameplay QA gate for a specific project, including the decision and when it was made. Agent Group checks the proposed order of work before a project has artifacts to review. [R2Studio delivery gate](https://github.com/yang-ung/R2Studio/blob/845923e51534a78d1c2d19e0f79387464b274a00/db/migrations/038_project_delivery_gates.sql)

## Project Status and License

This repository is a curated source snapshot. The validator and demo run locally. The control-plane excerpts depend on omitted storage, authentication and native integration modules. The full dashboard, execution bridge, agent runtime and operational data remain private. End-to-end agent execution and the quality of generated deliverables were outside the demo.

The recording uses a synthetic blueprint and contains only the local terminal interaction. The repository has no license file.
