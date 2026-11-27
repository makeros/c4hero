---
title: "Fix the two failing e2e tests on main"
id: "015"
status: pending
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

- [ ] Reproduce both failures locally
- [ ] Find the commit that broke each (git bisect if needed)
- [ ] Fix the app or update the test, with the reason
- [ ] Confirm in CI

## Notes

- Source: c4hero plugin review, 2026-11-25.
