---
title: "Add a /c4hero:bootstrap command for repos without a model"
id: "005"
status: completed
priority: medium
type: feature
tags: ["plugin", "command"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/commands"]
context:
  - "plugins/c4hero/commands/sync-from-code.md"
  - "plugins/c4hero/skills/model-from-codebase/SKILL.md"
verify:
  - type: assert
    check: "Running /c4hero:bootstrap in a repo without a workspace asks for confirmation before writing and ends with `c4hero check` ok"
  - type: assert
    check: "The new workspace has a system context view and a container view"
  - type: bash
    run: "node scripts/check-skill-dsl-examples.mjs"
completed_at: 2026-11-27
---

# Add a /c4hero:bootstrap command for repos without a model

## Context

`model-from-codebase` supports creating a model, but the only command is `/c4hero:sync-from-code`, framed as update mode, which offers `init` as a side path. A new user has no obvious starting point.

## Goal

In a repository with no `.dsl` workspace, `/c4hero:bootstrap` runs `model-from-codebase` in create mode: confirms the product name and file location, proposes people, systems, containers and relationships with their sources, and after confirmation writes them with `init` and `apply`, links existing docs, and ends with a clean `check`.

Out of scope: component-level modelling; deployment views (separate task).

## Evidence

- In a sample repository without a workspace, the command asks before writing and produces a workspace that passes `check` with a system context and a container view.
- `/c4hero:sync-from-code` points repositories without a workspace to `/c4hero:bootstrap`.

## Tasks

- [x] Write `plugins/c4hero/commands/bootstrap.md`
- [x] Point `sync-from-code` at it when no workspace exists
- [x] List it in the plugin README and root README
- [x] Try it on a sample repository

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a prompt-only command, `plugins/c4hero/commands/bootstrap.md`, that runs `model-from-codebase` in create mode: it first proves there is no workspace (`c4hero list` fails with `NOT_FOUND`; any other result hands off to `/c4hero:sync-from-code`), asks for the product name and the `.dsl` location (default `workspace.dsl` at the repo root), then follows the skill's Steps 1, 2, 4 and 5 and writes with `init --file`, `apply --plan`, `link-doc` and `check`. Deployment (Step 3) is skipped, as the task scopes it out; the command ends by offering `/c4hero:sync-from-code` when infrastructure files exist. Rejected: a flag on `sync-from-code` for create mode, because the point is a discoverable starting command.

**Steps.**
1. Write `plugins/c4hero/commands/bootstrap.md` (frontmatter as the other commands; steps: detect, confirm name and location, discover, propose with sources and stop, write, link docs, check, report). Make `model-from-codebase`'s "no workspace" line name the confirmed name and location and point to the command. Check: `node scripts/check-skill-plan-examples.mjs`, `node scripts/check-skill-dsl-examples.mjs`.
2. Point `sync-from-code` step 1 (and `trace` step 1, which suggests `sync-from-code` for a missing model) at `/c4hero:bootstrap` when `list` reports `NOT_FOUND`. Check: read the diff.
3. List the command in `plugins/c4hero/README.md` and the root `README.md`; bump the plugin to 0.6.0 in both manifests and add a CHANGELOG entry, as 0.4.0 and 0.5.0 did. Check: `node scripts/check-plugin-version.mjs`.
4. Try it on a sample repository in the scratchpad (README, a two-package npm workspace with a web app and an API, a Postgres client, a Stripe call, a `docs/` page, no `.dsl`): `claude -p --plugin-dir plugins/c4hero '/c4hero:bootstrap'` must ask and write nothing; a continued run with approval must leave a workspace where `check` is ok and `views` lists a systemContext and a container view. Also run `/c4hero:sync-from-code` there before bootstrapping and see it point to `/c4hero:bootstrap`.
5. `npm run check`, `taskmd verify 005`, worklog, commit.

**Evidence mapping.**
- "Asks before writing and produces a workspace that passes `check` with a system context and a container view" and both `assert` entries: steps 1 and 4 (fixture runs).
- "`/c4hero:sync-from-code` points repositories without a workspace to `/c4hero:bootstrap`": step 2, shown in step 4.
- `bash: node scripts/check-skill-dsl-examples.mjs`: steps 1 and 5.

**Risks.** The container view is auto-created only when the first container is added (per the skill); if the fixture shows it missing, the command adds an explicit `addView` of type `container`. A `-p` run cannot answer the name/location question interactively, so the first fixture run passes the answers as arguments or accepts the stated defaults; the command must still stop before writing.
