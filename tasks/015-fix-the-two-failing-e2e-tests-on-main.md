---
title: "Fix the two failing e2e tests on main"
id: "015"
status: completed
priority: high
type: bug
tags: ["ci", "app", "e2e"]
created_at: "2026-11-27"
effort: medium
touches: ["app/e2e"]
context:
  - "e2e/journeys/collection-workspace-canvas.spec.ts"
  - "e2e/scenarios/gauntlet-regressions.spec.ts"
  - "playwright.config.ts"
verify:
  - type: bash
    run: "npx playwright test e2e/journeys/collection-workspace-canvas.spec.ts e2e/scenarios/gauntlet-regressions.spec.ts"
  - type: assert
    check: "The e2e job passes on main in CI"
  - type: assert
    check: "Notes record the cause of each failure"
completed_at: 2026-11-27
---

# Fix the two failing e2e tests on main

## Context

CI run 45977980742 on main (commit 96de8a3, 2026-11-27) fails the e2e job on 2 of 210 tests, with all retries failing: `e2e/journeys/collection-workspace-canvas.spec.ts:267` (collection and workspace autosave journey, times out at 30 s) and `e2e/scenarios/gauntlet-regressions.spec.ts:168` (edge labels stay readable under orthogonal routing; `toBeVisible` fails). Earlier runs on main also failed.

## Goal

Both tests pass reliably on CI, either by fixing a regression in the app or by updating a test whose expectation changed on purpose (for example after the orthogonal route grips or sequence view), with the cause recorded in Notes.

Out of scope: other flaky tests; new e2e coverage.

## Evidence

- Both specs pass locally and in three consecutive CI runs on main.
- The cause of each failure is written down.

## Tasks

- [x] Reproduce both failures locally
- [x] Find the commit that broke each (git bisect if needed)
- [x] Fix the app or update the test, with the reason
- [ ] Confirm in CI

## Notes

- Source: c4hero plugin review, 2026-11-25.
- Cause, `collection-workspace-canvas.spec.ts:267`: test expectation, not an app bug. `git bisect` names ec386af (view mode toggle on the tool rail). The rail is centred vertically (`top: 50%`), so each added button grows it up and down. With the AI assistant button above it, it now covers pane point (30, 180), where the journey clicked to deselect. The AI button took the click until the 30 s timeout. Fix: use the fixture's `clearSelection()`, which clicks at (20, 20).
- Cause, `gauntlet-regressions.spec.ts:168`: test expectation, not an app bug. The test passes at b9e7174^ and fails at b9e7174 (orthogonal middle-segment drag). That commit keeps React Flow's edge selection across non-structural rebuilds, so the edited edge stays selected. `getEdgeLabelDensity` returns `full` for a selected edge, and the full label has none of the `span[title]` elements that only compact density renders. Fix: deselect before measuring the compact label.

## Implementation Plan

**Approach.** Both failures reproduce locally and come from intended app changes, so the tests change, not the app. The journey test clicks empty canvas at pane position (30, 180). Since ec386af (view mode toggle) the vertically centred tool rail is tall enough to cover that point, so the AI assistant button takes the click. The gauntlet test reads compact-label `title` spans while its edge is still selected. Since b9e7174 (orthogonal segment drag), edge selection survives edits, and a selected edge renders its label at full density with no `title`. Rejected: shrinking or moving the rail, or dropping the selection after edits. Both behaviours are intended, and the canvas is meant to sit under floating chrome.

**Steps.**
1. Journey test: replace the three `clickCanvas({ x: 30, y: 180 })` calls with the fixture's `clearSelection()`, which clicks at (20, 20), clear of the rail — `e2e/journeys/collection-workspace-canvas.spec.ts`. Check: `CI=1 npx playwright test e2e/journeys/collection-workspace-canvas.spec.ts --retries=0` passes 3× (`--repeat-each=3`).
2. Gauntlet test: call `workspace.clearSelection()` after setting the line style, before checking the compact label, and say why in a comment — `e2e/scenarios/gauntlet-regressions.spec.ts`. Check: the spec passes with `--repeat-each=3`.
3. Record the causes in `## Notes`, run the full e2e suite and `npm run check`, then `taskmd verify 015`.
4. CI confirmation: CI runs on pushes to main, and the implementer never pushes. After the fast-forward, the user pushes main and the three consecutive CI runs are checked then (see Risks).

**Evidence mapping.**
- "Both specs pass locally": steps 1–2 (repeated runs) and the full suite in step 3.
- "Three consecutive CI runs on main": needs pushes to main, which the user does after merge. The review will say this item is still open.
- "The cause of each failure is written down": step 3 (Notes, with the bisected commits).

**Risks.** (20, 20) could land on other chrome at some viewport. It is already the fixture's shared deselect point and passes in the current layout. CI timing differs from local runs, so I run each spec repeatedly. The full local suite may show unrelated flakes, e.g. `navigation.spec.ts:121`, which failed once in CI run 45981165426. Those are out of scope; I will note them and not fix them.
