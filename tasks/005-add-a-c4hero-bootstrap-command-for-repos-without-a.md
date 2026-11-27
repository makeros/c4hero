---
title: "Add a /c4hero:bootstrap command for repos without a model"
id: "005"
status: pending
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

- [ ] Write `plugins/c4hero/commands/bootstrap.md`
- [ ] Point `sync-from-code` at it when no workspace exists
- [ ] List it in the plugin README and root README
- [ ] Try it on a sample repository

## Notes

- Source: c4hero plugin review, 2026-11-25.
