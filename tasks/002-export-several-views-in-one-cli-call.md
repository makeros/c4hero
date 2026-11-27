---
title: "Export several views in one CLI call"
id: "002"
status: pending
priority: medium
type: feature
tags: ["plugin", "cli", "export"]
created_at: "2026-11-27"
effort: medium
touches: ["cli/export"]
context:
  - "src/cli/commands/export.ts"
  - "src/cli/export/cdp.ts"
  - "specifications/export-for-proposal/export-for-proposal.plan.md"
verify:
  - type: bash
    run: "npx vitest run src/cli/commands/export.test.ts"
  - type: assert
    check: "`export --all --format png --out-dir out` on the bigBank template writes one PNG per view key from `c4hero views`"
  - type: assert
    check: "`data` lists every file with its size, and any per-view error without failing the others"
---

# Export several views in one CLI call

## Context

`c4hero export` renders one view per call and launches a browser each time. Generating documentation (the architecture overview task) or reviewing every view means one slow call per view.

## Goal

`c4hero export --all` or `--views a,b,c` with `--out-dir <dir>` renders each view to `<dir>/<viewKey>.<format>` in one browser session, reports every file written, and reports a view that fails without stopping the others.

Out of scope: zip packaging; new export formats.

## Evidence

- Unit tests with the fake export deps cover `--all`, `--views`, `--out-dir` and a partial failure.
- Exporting all views of the bigBank template writes one file per key listed by `c4hero views`, with one browser launch.

## Tasks

- [ ] Add `--all`, `--views` and `--out-dir` and validate them against `--out`
- [ ] Render several views in one browser and page session
- [ ] Report per-view results and keep exit code semantics clear for partial failures
- [ ] Tests, CLI reference and `/c4hero:export`, then rebuild the bundle

## Notes

- The app's 'Export for proposal' plan covers the same need in the UI; reuse its naming where it fits.
- Source: c4hero plugin review, 2026-11-25.
