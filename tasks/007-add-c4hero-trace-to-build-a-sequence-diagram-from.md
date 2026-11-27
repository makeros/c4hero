---
title: "Add /c4hero:trace to build a sequence diagram from code"
id: "007"
status: completed
priority: high
type: feature
tags: ["plugin", "command"]
created_at: "2026-11-27"
effort: medium
touches: ["plugin/commands", "plugin/skills"]
context:
  - "plugins/c4hero/skills/c4hero-modeling/SKILL.md"
  - "plugins/c4hero/skills/c4hero-modeling/references/cli-reference.md"
  - "src/cli/commands/apply.ts"
verify:
  - type: assert
    check: "/c4hero:trace '<scenario>' proposes steps, each citing a file and line, before writing anything"
  - type: assert
    check: "After approval `c4hero views` lists the view with renderAs: sequence and a sequenceOrder"
  - type: assert
    check: "`c4hero export --view <key>` renders a sequence diagram with numbered messages"
completed_at: 2026-11-27
---

# Add /c4hero:trace to build a sequence diagram from code

## Context

Plans can now add a dynamic view, add its steps and draw it as a sequence diagram (`addView` dynamic, `addStep`, `updateView` with `renderAs` and `sequenceOrder`). Nothing guides an agent to derive those steps from the code.

## Goal

`/c4hero:trace <scenario>` follows a scenario (for example 'checkout') through the code from its entry point across containers, data stores, queues and external APIs, proposes ordered steps with file citations, and after confirmation writes one dynamic view drawn as a sequence diagram with lifelines in call order, exporting it if asked.

Out of scope: component-level traces; parallel step groups.

## Evidence

- The command proposes steps that each cite a file and line before writing anything.
- After approval `c4hero views` shows the new dynamic view with `renderAs: sequence` and a `sequenceOrder`.
- Exporting the view renders a sequence diagram with numbered messages.

## Tasks

- [x] Write `plugins/c4hero/commands/trace.md`
- [x] Define how to find entry points and follow calls across deployables
- [x] Generate the plan (addView, addStep, updateView) and apply on approval
- [x] Try it on a sample repository and export the result

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add one command file, `plugins/c4hero/commands/trace.md`, in the style of
the existing commands: read the model, trace the scenario through the code, propose
ordered steps with `path:line` citations, stop for approval, then write one dynamic view
with a single `apply --plan` (`addView`, `addStep`s, `updateView` with `renderAs:
"sequence"` and `sequenceOrder` in call order) and export on request. The tracing rules
(entry points, which calls become steps, mapping a call to a model element) live in the
command itself, because only this command uses them; a new skill was rejected as scope
beyond the task. CLI behaviour the command relies on was checked against the bundle on a
`microservices` workspace: a step reuses an existing `src->dst` relationship and keeps its
own description; a forward step without one creates a relationship labelled with the step
text and no technology (so the plan adds missing relationships first with a verb phrase and
technology); a response step needs the forward relationship `to->from`; a scope-less
dynamic view refuses containers, so the view is scoped to the system that owns the entry
point; export draws numbered messages.

**Steps.**
1. Write `plugins/c4hero/commands/trace.md`: frontmatter (`description`, `argument-hint:
   "<scenario> [export]"`, `allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep,
   Write`), the read-the-model step, entry-point discovery, call-following rules across
   deployables (HTTP/gRPC clients, DB and cache clients, queue publish then consumer,
   external SDKs), the proposal table, the approval stop, the plan (a ```json plan
   microservices example), apply, `views` and `check`, export. Check:
   `node scripts/check-skill-plan-examples.mjs plugins/c4hero/commands/trace.md`.
2. List the command in `plugins/c4hero/README.md`, bump the plugin to 0.4.0 in
   `plugins/c4hero/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`, add a
   CHANGELOG entry. Check: `node scripts/check-plugin-version.mjs`.
3. Try it on a sample repository: a small multi-service repo in the scratchpad (web app,
   orders API, worker on a queue, PostgreSQL, Stripe) with a c4hero model, then run
   `claude -p --plugin-dir plugins/c4hero "/c4hero:trace checkout"` there for the proposal,
   resume with approval and export. Record the proposal, the `c4hero views` output and the
   exported PNG in the worklog.
4. `npm run check`, `taskmd verify 007`.

**Evidence mapping.**
- Proposal cites a file and line per step before writing: step 1 (proposal table and the
  NEVER-write-before-approval rule), shown in step 3's first run.
- `c4hero views` shows the view with `renderAs: sequence` and a `sequenceOrder`: step 1
  (`updateView` in the plan, `views` check after apply), shown in step 3.
- Export renders a sequence diagram with numbered messages: step 1 (export step), shown by
  the PNG from step 3.

**Risks.** The nested `claude -p` run may hit permission prompts or behave differently in
print mode; if it does, I follow `trace.md` by hand in the sample repo and say so in the
worklog. Asynchronous hops can point the wrong way against the model (`consumer -> broker`
vs `broker -> consumer`); the command reuses the model's existing direction instead of
adding a reverse relationship.
