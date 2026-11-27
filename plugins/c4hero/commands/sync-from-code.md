---
description: Update the c4hero model from the current codebase by running the model-from-codebase workflow in update mode.
argument-hint: "[path-or-focus]"
allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep, Write
---

Bring the c4hero model in line with the code. To check only what the current branch changed, use `/c4hero:drift` instead. Use the `model-from-codebase` skill in update mode: read the existing model first, then propose only additions, changes and removals, never a rebuild.

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`.

Focus: `$ARGUMENTS`. If empty, cover the whole repository.

1. Run `c4hero list --pretty` and `c4hero views` to capture the current model. If `list` fails with `NOT_FOUND` (no workspace yet), say so and stop: `/c4hero:bootstrap` creates the first model. If the `.dsl` has `deploymentEnvironment` blocks, Read them: the CLI has no read command for deployment.
2. Follow `model-from-codebase` to discover services, data stores, queues and external APIs, and diff them against the model.
3. If the repository has infrastructure files (docker-compose, Kubernetes, Helm, Terraform, serverless), follow the skill's deployment step: diff the environments, nodes, instances and infrastructure nodes they describe against the existing ones, each with its source file. A new environment gets its own deployment view.
4. Present the proposed changes and wait for the user's confirmation before writing. Treat removals as destructive and confirm them separately, including deployment nodes and instances that no longer appear in the files.
5. Apply confirmed changes through `c4hero apply --plan <file.json>`, as the skill describes. Stale relationships are removed with `deleteRelationship` (by `source` and `destination`) in the same plan. Deployment elements are removed with `c4hero deploy remove <id> --env <environment>`, one call each, before the plan; a changed node is removed and re-added in the plan with the same `id`. Read `data.ops` and report any skipped or rejected entry with its reason.
6. Run `c4hero check` and report changed ids, the deployment views added or changed, and the result.

For a large repository (many services or deployables), suggest delegating this to the `architecture-modeler` agent so the discovery output stays out of this conversation.
