---
title: "Add an interview step and health score to /c4hero:review-model"
id: "010"
status: completed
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
completed_at: 2026-11-27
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

- [x] Read `health` from `check` at the start and the end
- [x] Add the interview step with suggested answers
- [x] Apply answers in one plan
- [x] Try it on a model with gaps

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** `check` already returns `data.health { filled, total, pct, gaps }`, so the command reads it at the start and after applying, and reports `before → after`. Health counts names, descriptions, technologies and relationship labels, not owners or statuses, so only description answers move the number; the report says so. Finding missing owners and statuses needs them per element, but `list` omits both and `show` per element is one call each, so `list` gains `status` and `owner` (only when set, like `description`). The interview runs after the findings: one AskUserQuestion per gap with suggested answers drawn from the model (owners already in use, the four statuses, one or two description drafts from the element's name, technology and relationships), plus Skip and Stop; missing descriptions move from the findings into the interview so the review never applies an invented text. The answers go into one `apply --plan` file, dry-run first. Rejected: asking several gaps per AskUserQuestion call, because the Goal asks for one question at a time.

**Steps.**
1. `list` shows `status` and `owner` — `src/cli/commands/read.ts`, `src/cli/commands/read.test.ts`, `plugins/c4hero/skills/c4hero-modeling/references/cli-reference.md`. Check: `npx vitest run src/cli/commands/read.test.ts`.
2. Rebuild the plugin bundle — `plugins/c4hero/bin/c4hero.mjs`. Check: `npm run build:plugin`; `list` on a fixture shows `owner`.
3. Health and interview in the command — `plugins/c4hero/commands/review-model.md`: health before from step 1's `check`, description/owner/status gaps routed to an interview step (order, grouping, cap, suggested answers, Skip/Stop), answers as one plan (`Write` added to `allowed-tools`, file outside the repository), final `check` with `health before → after`. Check: read it against the Goal.
4. Release — plugin and marketplace to 0.9.0, `CHANGELOG.md`, `plugins/c4hero/README.md` command line if needed.
5. Try it — a fixture workspace in the scratchpad with elements missing descriptions, owners and statuses. A fresh subagent follows `review-model.md` with scripted answers (it cannot ask the user, so the brief gives it the answers to pick); record health before/after, the questions asked and the plan in the worklog. Then `npm run check` and `taskmd verify 010`.

**Evidence mapping.**
- Health before, at least one owner or description question, answers applied, higher health after: steps 1–3, shown by step 5's run (description answers raise `pct`).
- verify "health before and after": step 3 (health line at the start and in the final report), seen in step 5.
- verify "at least one question with a suggested answer": step 3's interview, with step 1 letting it find missing owners and statuses; step 5 records the questions.
- verify "one `apply` plan, health rises": step 3's single plan; step 5 records the plan and `pct` before and after.

**Risks.** A large model has many gaps; the interview caps at about 10 questions, asks descriptions first (they raise health), groups owner and status per software system, and asks before continuing. A subagent cannot call AskUserQuestion on the user's behalf, so step 5 proves the flow with scripted answers; the user's review run is the interactive check.
