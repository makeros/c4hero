---
title: "Add /c4hero:drift to check a branch against the model"
id: "006"
status: completed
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
completed_at: 2026-11-27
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

- [x] Write `plugins/c4hero/commands/drift.md` with the diff-scoped discovery rules
- [x] Reuse model-from-codebase's mapping to C4
- [x] Propose a plan and apply on approval
- [x] Try it on a branch with a real architecture change

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a prompt-only command, `plugins/c4hero/commands/drift.md`, that scopes discovery to `git diff <base>...HEAD` (default `origin/main`, falling back to `main` with a note when `origin/main` does not resolve): it lists changed files, sorts them into architecture-relevant and not (docs, tests, styling and lockfile-only changes are not), reads only the added and removed lines of the relevant ones, maps them to C4 with `model-from-codebase` Steps 2 and 3 instead of restating them, and compares with the model on `HEAD`. It reports each drift item with `path:line` citations, writes the plan to a temporary file and runs `apply --dry-run` before asking, then applies only on approval (removals confirmed separately), ending with `check`. Rejected: a branch mode on `/c4hero:sync-from-code`, because drift is read-only by default and its report (diff-cited, "no drift" as a first-class answer) differs from a full sync.

**Steps.**
1. Write `plugins/c4hero/commands/drift.md`: frontmatter (`allowed-tools` adds read-only `git` calls: `rev-parse`, `merge-base`, `diff`, `log`, `show`, `status`), rules, then sections: resolve the base, list changed files, classify them (a table of file kinds and the signals in their added and removed lines: new deployables, data-store, queue and external-API clients, removed services, changed protocols or technology, infrastructure), read the model, compare, report (drift table, or "No drift" with what was checked), write the plan and dry-run it, apply on approval, check. Include a ```json plan microservices example with `addContainer`, `addRelationship`, `updateRelationship` and `deleteRelationship` so the example checker applies it. Check: `node scripts/check-skill-plan-examples.mjs plugins/c4hero/commands/drift.md`.
2. Point to it: `sync-from-code` mentions `/c4hero:drift` for a branch-scoped check; list it in `plugins/c4hero/README.md` and the root `README.md`; bump the plugin to 0.9.0 in both manifests and add a CHANGELOG entry. Check: `node scripts/check-plugin-version.mjs`.
3. Try it on a fixture repository in the scratchpad: a modelled `main` (web, API, Postgres, workspace.dsl) pushed to a bare `origin`; branch `feature/notifications` adds a `notifications` service package with a Postgres client and an SMTP or SendGrid call, plus a compose service; branch `docs/readme` changes only markdown. Run `claude -p --plugin-dir plugins/c4hero '/c4hero:drift'` on each (default base `origin/main`). Expect the first to report the missing container and relationships with citations and a plan whose dry-run has no skipped or rejected ops, writing nothing; the second to report no drift. Then approve on the first and check `check` is ok.
4. `npm run check`, `taskmd verify 006`, worklog, commit.

**Evidence mapping.**
- "On a branch that adds a service with a database client, the command reports the missing container and relationship, citing the files, with a plan that `apply --dry-run` accepts" and the first and third `assert` entries: step 1 (procedure), step 3 (fixture run on `feature/notifications`, dry-run output read from the run).
- "On a branch with only documentation changes it reports no drift" and the second `assert`: step 1 (classification table), step 3 (`docs/readme` run).

**Risks.** `-p` mode denies tools that a command's `allowed-tools` does not cover on later turns (seen in 005), so the approval run may need `--allowedTools`; that is a harness limit, not the command's. A three-dot diff needs a merge base: if `origin/main` is missing or unrelated, the command stops and asks for a base instead of guessing. The model may already be edited on the branch: the comparison is against the `.dsl` on `HEAD`, so a branch that updates both shows no drift, which is correct.
