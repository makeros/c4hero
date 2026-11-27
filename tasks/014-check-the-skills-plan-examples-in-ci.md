---
title: "Check the skills' plan examples in CI"
id: "014"
status: pending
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

- [ ] Define a fence convention that names the template to apply against
- [ ] Write `scripts/check-skill-plan-examples.mjs`
- [ ] Mark the existing examples and fix any that fail
- [ ] Add the step to the plugin-bundle job in CI

## Notes

- The c4hero-modeling example refers to `legacyBilling`, which no template has; give it a template where every id exists, or mark expected skips.
- Source: c4hero plugin review, 2026-11-25.
