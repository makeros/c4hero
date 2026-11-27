---
title: "Add /c4hero:drift to check a branch against the model"
id: "006"
status: pending
priority: medium
type: feature
tags: ["plugin", "command"]
created_at: "2026-11-27"
effort: medium
touches: ["plugin/commands"]
context:
  - "plugins/c4hero/commands/sync-from-code.md"
  - "plugins/c4hero/skills/model-from-codebase/SKILL.md"
  - "plugins/c4hero/skills/c4hero-modeling/references/cli-reference.md"
verify:
  - type: assert
    check: "On a branch adding a service, /c4hero:drift lists the missing container and relationship with the files that show them"
  - type: assert
    check: "On a docs-only branch it reports no drift"
  - type: assert
    check: "The proposed plan passes `c4hero apply --dry-run` with no rejected or skipped operations"
owner: dev-1
---

# Add /c4hero:drift to check a branch against the model

## Context

Model drift is caught only by running `/c4hero:sync-from-code` over the whole repository. Plans can now update and delete relationships by source and destination, so a change scoped to one branch can be checked precisely.

## Goal

`/c4hero:drift [base]` reads `git diff <base>...HEAD` (default `origin/main`), finds architecture-relevant changes (new deployables, data stores, queues, external API clients, removed services, changed protocols), compares them with the model, and reports the drift with file citations and a ready plan, which it applies only on approval.

Out of scope: running it automatically in CI (follow-up task).

## Evidence

- On a branch that adds a service with a database client, the command reports the missing container and relationship, citing the files, with a plan that `apply --dry-run` accepts.
- On a branch with only documentation changes it reports no drift.

## Tasks

- [ ] Write `plugins/c4hero/commands/drift.md` with the diff-scoped discovery rules
- [ ] Reuse model-from-codebase's mapping to C4
- [ ] Propose a plan and apply on approval
- [ ] Try it on a branch with a real architecture change

## Notes

- Source: c4hero plugin review, 2026-11-25.
