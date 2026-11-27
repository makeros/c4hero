---
title: "Check the skills' plan examples in CI"
id: "014"
status: completed
priority: high
type: chore
tags: ["plugin", "ci"]
created_at: "2026-11-27"
effort: small
touches: ["ci", "plugin/skills"]
context:
  - "scripts/check-skill-dsl-examples.mjs"
  - ".github/workflows/ci.yml"
  - "plugins/c4hero/skills/c4hero-modeling/SKILL.md"
  - "plugins/c4hero/skills/model-from-codebase/SKILL.md"
verify:
  - type: bash
    run: "node scripts/check-skill-plan-examples.mjs"
  - type: assert
    check: "Adding `\"bogus\": 1` to a plan example makes the script exit 1 naming the file and line"
completed_at: 2026-11-27
---

# Check the skills' plan examples in CI

## Context

`scripts/check-skill-dsl-examples.mjs` checks only the DSL examples in the skills. Plan JSON examples are not checked: one example silently lost its tags before `apply` started rejecting unknown fields, and the plan format has grown.

## Goal

CI fails when a plan JSON example in the plugin's skills or commands has a rejected or skipped operation when applied with `apply --dry-run` to the template it declares (for example an info string `json plan microservices`).

Out of scope: checking prose or CLI command examples.

## Evidence

- The new check passes on main.
- Adding an unknown field to an example makes it fail, naming the file and line.

## Tasks

- [x] Define a fence convention that names the template to apply against
- [x] Write `scripts/check-skill-plan-examples.mjs`
- [x] Mark the existing examples and fix any that fail
- [x] Add the step to the plugin-bundle job in CI

## Notes

- The c4hero-modeling example refers to `legacyBilling`, which no template has; give it a template where every id exists, or mark expected skips.
- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Mark each plan example with the info string `json plan <template>`, where
`<template>` is one of the `c4hero init` templates (`blank`, `microservices`, `monolith`,
`eventDriven`, `bigBank`). A new script, modelled on `check-skill-dsl-examples.mjs`, walks
every markdown file in `plugins/c4hero/{skills,commands,agents}`, creates the declared
template with the bundled CLI in a temp dir, runs `apply --plan --dry-run` and fails on any
`rejected` or `skipped` entry, naming `file:line` of the offending operation. A ```` ```json ````
block that holds `"operations"` but is not marked `plan` also fails, so a new example cannot
slip past. Rejected alternative: a fixture workspace per example kept in `scripts/` — the
templates already exist, ship in the CLI and need no upkeep.

**Steps.**
1. Write `scripts/check-skill-plan-examples.mjs` (fence convention in its header comment).
   Check: running it before marking reports both examples as unmarked.
2. Mark the examples: `c4hero-modeling/SKILL.md` as `json plan microservices`,
   `model-from-codebase/SKILL.md` as `json plan blank`. Fix the modeling example's two
   skipped ops (today: `orderService->billing` and `legacyBilling` do not exist in any
   template) by updating `orderService -> rabbitMQ` ("Publishes order events", made
   Asynchronous) and deleting `userService -> rabbitMQ`. Rebuild the plugin if the skills
   are bundled (they are not; they ship as markdown). Check: the script prints `ok` for both.
3. Add `Validate plan examples in the plugin skills` to the `plugin-bundle` job in
   `.github/workflows/ci.yml`, after the DSL example step. Check: the YAML reads correctly.
4. Evidence run: add an unknown field to an example in a scratch copy, run the script on
   it, confirm the failure names file and line; `npm run check`; `taskmd verify 014`.

**Evidence mapping.**
- "The new check passes on main" — steps 1–2; shown by the script exiting 0 on the branch
  before the fast-forward.
- "Adding an unknown field makes it fail, naming the file and line" — step 1's error
  output; shown in step 4.

**Risks.** `init` refuses a `--file` outside the project root (git root of the cwd, else
the cwd), so the script runs the CLI with the temp dir as cwd. The op-to-line mapping finds
the n-th `"op"` key in the block; if the count does not match the operations, the message
falls back to the fence line plus the operation index.
