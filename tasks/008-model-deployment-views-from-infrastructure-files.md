---
title: "Model deployment views from infrastructure files"
id: "008"
status: completed
priority: high
type: feature
tags: ["plugin", "skill"]
created_at: "2026-11-27"
effort: medium
touches: ["plugin/skills"]
context:
  - "plugins/c4hero/skills/model-from-codebase/SKILL.md"
  - "src/cli/commands/deployment.ts"
  - "src/cli/commands/apply.ts"
verify:
  - type: assert
    check: "On a fixture with docker-compose and k8s manifests, the proposal lists environments, nodes and instances with source files"
  - type: assert
    check: "After applying, `c4hero check` is ok and `c4hero views` lists a deployment view per environment"
  - type: bash
    run: "node scripts/check-skill-dsl-examples.mjs"
completed_at: 2026-11-27
---

# Model deployment views from infrastructure files

## Context

`model-from-codebase` already reads docker-compose, Kubernetes, Helm, Terraform and serverless files but turns them only into containers. Plans now support deployment environments, nodes, instances and deployment views.

## Goal

`model-from-codebase` (and `/c4hero:sync-from-code`) propose a deployment environment per environment found in the infrastructure files (for example compose as Local, Kubernetes overlays as Staging and Production, Terraform workspaces) with nodes, container instances and infrastructure nodes citing their files, and write them with the plan's deployment operations plus a deployment view.

Out of scope: cost or sizing data; reading live cloud state.

## Evidence

- On a fixture with docker-compose and Kubernetes manifests, the proposal lists environments, nodes and instances with their source files.
- The applied plan passes `check`, and the deployment view exports.

## Tasks

- [x] Add a deployment step to model-from-codebase (discovery table and mapping rules)
- [x] Add a deployment example to the skill's plan
- [x] Cover update mode in sync-from-code
- [x] Try it on a fixture with compose and Kubernetes files

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Extend `plugins/c4hero/skills/model-from-codebase/SKILL.md` with a
deployment step: a discovery table that says which infrastructure file yields which
environment (compose = Local, Kustomize overlays or Helm values files = one environment
each, Terraform workspaces or `envs/<name>` folders, serverless stages), mapping rules to
deployment nodes, container instances and infrastructure nodes, a proposal section that
cites the source file per entry, and a checked `json plan microservices` example that
writes two environments and one deployment view each. Update mode (Step 5 of the skill and
`commands/sync-from-code.md`) reads the existing `deploymentEnvironment` blocks from the
`.dsl` (the CLI has no read command for deployment) and proposes additions, with removals
as questions done through `c4hero deploy remove`, since plans have no deployment delete op.
A separate deployment skill or command was rejected: the discovery already happens in this
skill and the task asks to extend it. CLI behaviour the text relies on was checked against
the bundle on a `microservices` workspace: the 19-op deployment plan applies with nothing
skipped, `check` is clean, implied instance relationships are drawn and the view exports;
node ids derived from names collide with container ids (`apiGateway2`), so the plan gives
nodes explicit `id`s; two deployment views on one system get `platform-deployment`,
`platform-deployment-2`, so the plan gives each a `key`; re-adding an existing environment
is a no-op.

**Steps.**
1. Add the deployment discovery table, mapping rules, proposal items and the plan example
   to `model-from-codebase/SKILL.md`; extend Step 5 for deployment. Check:
   `node scripts/check-skill-plan-examples.mjs` and
   `node scripts/check-skill-dsl-examples.mjs`.
2. Cover update mode in `plugins/c4hero/commands/sync-from-code.md` (read existing
   environments, add under existing node ids, removals via `deploy remove` confirmed
   separately), mention deployment in `agents/architecture-modeler.md` return summary and
   in `plugins/c4hero/README.md`; bump the plugin to 0.5.0 in `plugin.json` and
   `marketplace.json`, CHANGELOG entry. Check: `node scripts/check-plugin-version.mjs`.
3. Try it on a fixture in the scratchpad: a small repo with `docker-compose.yml`,
   `k8s/base` plus `k8s/overlays/staging` and `k8s/overlays/production`, and an existing
   container model. Run `claude -p --plugin-dir plugins/c4hero` asking to model the
   deployment, check the proposal lists environments, nodes and instances with source
   files, then approve, apply, `check`, `views`, export a deployment view. Then a second
   run with `/c4hero:sync-from-code` after adding a service to compose, to exercise update
   mode. Record results in the worklog.
4. `npm run check`, `taskmd verify 008`.

**Evidence mapping.**
- Proposal lists environments, nodes and instances with their source files (verify 1):
  step 1 (proposal section), shown by step 3's first run.
- Applied plan passes `check`, `views` lists a deployment view per environment, and the
  view exports (verify 2): step 1 (plan with one `addView` per environment), shown in
  step 3.
- `check-skill-dsl-examples.mjs` (verify 3): step 1 adds no DSL examples, so it stays
  green; the plan example is covered by `check-skill-plan-examples.mjs`.

**Risks.** The nested `claude -p` run needs `--allowedTools` for the approval turn (seen
in 007); if print mode misbehaves I follow the skill by hand on the fixture and say so.
The export draws instances and their implied relationships but, in the probe, not the
deployment-node boundaries; that is the exporter, outside this task, and I will raise it
in review rather than fix it here.
