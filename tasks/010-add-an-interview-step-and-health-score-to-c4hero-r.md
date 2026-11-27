---
title: "Add an interview step and health score to /c4hero:review-model"
id: "010"
status: pending
priority: medium
type: improvement
tags: ["plugin", "command"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/commands"]
context:
  - "plugins/c4hero/commands/review-model.md"
  - "src/cli/commands/workspace.ts"
  - "src/lib/ai/sweep.ts"
verify:
  - type: assert
    check: "The review prints model health before and after"
  - type: assert
    check: "It asks at least one question about a missing owner, status or description, with a suggested answer"
  - type: assert
    check: "Answers are applied in one `apply` plan and the health percentage rises"
owner: dev-1
---

# Add an interview step and health score to /c4hero:review-model

## Context

The app's 'Improve my model' asks about what the model cannot reveal (owners, status, purpose) and shows model health. `/c4hero:review-model` reports only rule-based findings, although `check` already returns `health { filled, total, pct, gaps }`.

## Goal

`/c4hero:review-model` reports the health percentage before and after, and after the rule-based findings asks the user, one question at a time with suggested answers, for missing owners, statuses and descriptions, then applies the answers in one plan.

Out of scope: writing descriptions with AI without the user's confirmation.

## Evidence

- On a model with gaps the command shows the health before, asks at least one question about a missing owner or description, applies the answers, and shows a higher health after.

## Tasks

- [ ] Read `health` from `check` at the start and the end
- [ ] Add the interview step with suggested answers
- [ ] Apply answers in one plan
- [ ] Try it on a model with gaps

## Notes

- Source: c4hero plugin review, 2026-11-25.
