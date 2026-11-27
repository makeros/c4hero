---
title: "Remove a deployment environment through the CLI"
id: "003"
status: pending
priority: low
type: feature
tags: ["plugin", "cli"]
created_at: "2026-11-27"
effort: medium
touches: ["cli/commands", "store/deployment"]
context:
  - "src/cli/commands/deployment.ts"
  - "src/store/workspace-types.ts"
  - "plugins/c4hero/README.md"
verify:
  - type: bash
    run: "npx vitest run src/cli/commands/deployment.test.ts"
  - type: assert
    check: "After `deploy env remove Production` the DSL has no `deploymentEnvironment \"Production\"` and no view refers to it"
  - type: assert
    check: "The known-limitation lines about removing environments are removed from the plugin README and c4hero-modeling skill"
---

# Remove a deployment environment through the CLI

## Context

`deploy remove` removes nodes, instances and infrastructure but not an environment, and the store only has `addDeploymentEnvironment`. Removing an environment means hand-editing the DSL, which is a documented known limitation.

## Goal

`c4hero deploy env remove <name>` and a plan operation `deleteDeploymentEnvironment` remove the environment with everything in it, handle its deployment views, and prune the sidecar.

Out of scope: renaming environments.

## Evidence

- Deployment command tests pass, including removal of an environment that has nodes and a deployment view.
- The 'removing a deployment environment' known limitation is gone from the plugin README and the modeling skill.

## Tasks

- [ ] Add a store action that deletes an environment and its deployment views
- [ ] Add `deploy env remove` and the plan operation
- [ ] Prune sidecar entries for removed elements and views
- [ ] Tests and docs, then rebuild the bundle

## Notes

- Open question: delete the environment's deployment views, or refuse and list them? Decide before implementing.
- Source: c4hero plugin review, 2026-11-25.
