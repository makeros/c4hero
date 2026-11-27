---
title: "Add /c4hero:trace to build a sequence diagram from code"
id: "007"
status: pending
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

- [ ] Write `plugins/c4hero/commands/trace.md`
- [ ] Define how to find entry points and follow calls across deployables
- [ ] Generate the plan (addView, addStep, updateView) and apply on approval
- [ ] Try it on a sample repository and export the result

## Notes

- Source: c4hero plugin review, 2026-11-25.
