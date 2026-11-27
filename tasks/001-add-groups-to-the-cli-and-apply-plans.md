---
title: "Add groups to the CLI and apply plans"
id: "001"
status: completed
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
completed_at: 2026-11-27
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

- [x] Design the CLI surface (`group add|update|remove`, flags for members and parent)
- [x] Add `src/cli/commands/groups.ts` on top of the store's group actions, with shared functions for `apply`
- [x] Add `addGroup`, `updateGroup`, `deleteGroup` to the plan spec in `apply.ts`
- [x] Report group membership in `list` and `show`
- [x] Tests, CLI reference and modeling skill, then rebuild the plugin bundle
- [x] Update the CLI documentation

## Notes

- Groups share the identifier namespace (`takenIds`), so group ids need the same collision checks as elements.
- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Groups have no identifier in Structurizr DSL: the parser mints a fresh `p<N>` id on every parse (`src/lib/dsl/parser-model.ts`, `nextId()`), so a group id is meaningless between two CLI runs. The CLI therefore addresses a group by name, or by its path `Outer/Inner` when the name is not unique (the serializer's own separator is `/`). A new `src/cli/commands/groups.ts` holds the `group add|update|remove` command, a read-only `groups` command, and shared functions (`addGroup`, `updateGroup`, `deleteGroup`) that `apply` calls in its CLI phase, the same pattern as `views.ts` and `deployment.ts`. Membership edits keep the invariant the serializer needs: an element sits in one chain of nested groups (a parent group holds every member of its children), so adding an element to a group moves it out of any unrelated group, and removing it from a group also removes it from that group's descendants. Rejected alternative: exposing the store's group ids, which change on every parse; and adding group ids to `takenIds` (the task note), which is unnecessary because group ids never reach the DSL.

**Steps.**
1. Group resolver and membership core in `src/cli/commands/groups.ts`: resolve by plan ref, path or unique name (`AMBIGUOUS`/`NOT_FOUND` with path candidates); `addGroup`, `updateGroup` (name, add/remove members, parent or top level), `deleteGroup` on top of the store's `addGroup`/`updateGroup`/`deleteGroup` (parent changes through a store `setState` draft, as `setProperties` in `elements.ts` does). Validation: name non-empty, no `/`, unique among siblings; no parent cycle; all members of one group at one level (people and systems, containers of one system, or components of one container); finally serialize and re-parse and refuse (`VALIDATION`) when the touched group would not come back with the same path and members. `GroupSerializationError` from the serializer becomes `VALIDATION` in `session.save` too, instead of `INTERNAL`. Check: `npx vitest run src/cli/commands/groups.test.ts`.
2. CLI commands `group add <name> [--members a,b] [--parent <group>]`, `group update <group> [--name] [--add-member r]... [--remove-member r]... [--parent <group>|'']`, `group remove <group>`, and `groups` listing `{ path, name, parent, members[] }`; register in `commands/index.ts`. Check: groups tests, `main.test.ts`.
3. Plan ops `addGroup { ref?, name, members?, parent? }`, `updateGroup { group, name?, addMembers?, removeMembers?, parent? }`, `deleteGroup { group }` in `apply.ts` (CLI phase, so members can be element refs created earlier in the plan; a group `ref` resolves within the plan, `data.refs` maps it to the final path; `changed.groups` lists touched paths). Check: `npx vitest run src/cli/commands/apply.test.ts`.
4. `list` adds `group` (path of the element's innermost group) per grouped element; `show` adds `group: <path> | null` — `read.ts`. Check: `read.test.ts`.
5. Conformance: a test in `src/lib/dsl/structurizr-conformance.test.ts` that applies a plan adding a nested group and validates the written DSL with the real Structurizr CLI, plus an `apply.test.ts` test that the written DSL re-parses with the same members. Run it locally if a Structurizr CLI and JDK can be set up (`.structurizr-cli/`, ignored); otherwise CI runs it.
6. Docs and bundle: `cli-reference.md` (group commands, `groups`, plan ops, `list`/`show` fields, `changed.groups`), modeling `SKILL.md`, `CHANGELOG.md`; `npm run build:plugin` and commit the bundle. Check: `npm run check`, `taskmd verify 001`.

**Evidence mapping.**
- CLI tests for the group commands and plan operations pass → steps 2 and 3 (`groups.test.ts`, `apply.test.ts`).
- A plan that adds a nested group serializes to DSL the conformance test accepts and that re-parses with the same members → step 5.
- `c4hero show <ref>` reports the element's group → step 4.

**Risks.** Existing workspaces whose groups already do not round-trip exactly (for example the per-component `group` property form) could trip the re-parse check; it compares only the groups the command touched, so unrelated groups cannot block an edit. The conformance test needs Java and the Structurizr CLI, which are not installed here; if they cannot be set up locally the test is written but only CI proves it, and I will say so in the review.
