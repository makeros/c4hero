---
title: "Add groups to the CLI and apply plans"
id: "001"
status: pending
priority: medium
type: feature
tags: ["plugin", "cli"]
created_at: "2026-11-27"
effort: large
touches: ["cli/commands", "cli/apply", "plugin/skills"]
context:
  - "src/types/model.ts"
  - "src/store/workspace-types.ts"
  - "src/cli/commands/apply.ts"
  - "src/cli/commands/views.ts"
verify:
  - type: bash
    run: "npx vitest run src/cli"
  - type: bash
    run: "npm run test:conformance"
  - type: assert
    check: "`c4hero group add` creates a group whose DSL re-parses with the same members and parent"
  - type: assert
    check: "`c4hero show <ref>` lists the group the element belongs to"
owner: dev-1
---

# Add groups to the CLI and apply plans

## Context

The app models groups (`model.groups`, nested through `parentId`; store actions `addGroup`, `updateGroup`, `deleteGroup`) and they round-trip through the DSL, but the CLI and `apply` plans cannot create, change or remove them. Agents either hand-edit the DSL, which the lossy guard often refuses, or leave groups out.

## Goal

An agent can create, rename, change the members of, nest and remove groups through `c4hero group add|update|remove` and the plan operations `addGroup`, `updateGroup` and `deleteGroup`, and `list`/`show` report which group an element belongs to.

Out of scope: group styling; changes to how the app renders groups.

## Evidence

- CLI tests for the group commands and plan operations pass.
- A plan that adds a nested group serializes to DSL that the Structurizr conformance test accepts and that re-parses with the same members.
- `c4hero show <ref>` reports the element's group.

## Tasks

- [ ] Design the CLI surface (`group add|update|remove`, flags for members and parent)
- [ ] Add `src/cli/commands/groups.ts` on top of the store's group actions, with shared functions for `apply`
- [ ] Add `addGroup`, `updateGroup`, `deleteGroup` to the plan spec in `apply.ts`
- [ ] Report group membership in `list` and `show`
- [ ] Tests, CLI reference and modeling skill, then rebuild the plugin bundle
- [ ] Update the CLI documentation

## Notes

- Groups share the identifier namespace (`takenIds`), so group ids need the same collision checks as elements.
- Source: c4hero plugin review, 2026-11-25.
