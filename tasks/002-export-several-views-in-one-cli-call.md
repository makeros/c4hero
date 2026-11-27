---
title: "Export several views in one CLI call"
id: "002"
status: completed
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
completed_at: 2026-11-27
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

- [x] Add `--all`, `--views` and `--out-dir` and validate them against `--out`
- [x] Render several views in one browser and page session
- [x] Report per-view results and keep exit code semantics clear for partial failures
- [x] Tests, CLI reference and `/c4hero:export`, then rebuild the bundle

## Notes

- The app's 'Export for proposal' plan covers the same need in the UI; reuse its naming where it fits.
- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Keep `export` one command and turn its render step into a batch: one
browser launch, one page, then `window.__c4heroExport` once per view (the viewer
already supports repeated calls, `src/lib/exportViewer.ts`). `--view` becomes a batch
of one and keeps its current `data` shape and errors; `--views a,b,c` / `--all` write
`<out-dir>/<viewKey>.<format>` and return `data: { format, outDir, exported: [{ view,
out, bytes }], failed: [{ view, reason }], browser }` (`exported`/`reason` follow the
proposal export's naming). Rejected: looping the single-view path per view, which
relaunches the browser each time and is what the task removes.

**Flag rules.** Exactly one of `--view`, `--views`, `--all` (`USAGE` otherwise).
`--out` only with `--view`; `--out` and `--out-dir` exclusive. `--out-dir` defaults to
the `.dsl` directory like `--out` does, must stay inside the project root, contain no
hidden segment, and not be an existing file. `--views` is comma-separated, repeatable,
deduplicated, order kept; every key is checked before launching (`NOT_FOUND` with
candidates). `--all` is a new boolean flag in `args.ts`.

**Failure semantics.** A view the viewer rejects (e.g. no elements) or whose file
cannot be written goes to `failed` and the batch continues. A browser-level error
(crash, CDP failure) falls back to the next candidate only while no view has finished;
after that the remaining views are reported failed with that reason. The hard timeout
becomes `timeoutMs` per view (unchanged for one view); on timeout, views not yet done
are failed. Exit codes: all exported → `ok: true`, exit 0. Some failed → `ok: false`,
`error.code: VALIDATION` (exit 2, as a single-view viewer error is today), message
"N of M views failed", `candidates` = `<view>: <reason>`, and `data` still listing what
was written. Nothing could start (no browser, every candidate failed before the first
view, viewer missing) → `EXPORT_ENV` exit 4 as today.

**Steps.**
1. Flags and validation: `--all`, `--views`, `--out-dir`, mutual exclusion, out-dir
   checks — `src/cli/args.ts`, `src/cli/commands/export.ts`. Check: new USAGE tests in
   `src/cli/commands/export.test.ts`; existing tests unchanged and passing.
2. Batch render in one browser/page session with per-view results, candidate fallback
   rule and per-view timeout budget — `src/cli/commands/export.ts`. Check: tests for
   `--all` (one launch, one `openPage`, one file per `allViewsOf` key), `--views`
   order/dedupe, `--out-dir`, a partial failure (viewer error on one view → others
   written, exit-2 result with `data`), browser crash mid-batch.
3. Docs: CLI reference, `c4hero-modeling` SKILL.md export section, `/c4hero:export`
   (accept `all` or several keys), CHANGELOG, plugin version bump to 0.6.0 —
   `plugins/c4hero/...`, `CHANGELOG.md`. Check: read through.
4. `npm run build:plugin`, commit the bundle; real run of the built CLI:
   `c4hero init --template bigBank` in a temp git dir, `views`, then
   `export --all --format png --out-dir out` with `C4HERO_BROWSER` pointing at a wrapper
   script that logs each launch. Check: one PNG per key, one line in the launch log.
5. `npm run check`, `taskmd verify 002`.

**Evidence mapping.**
- Unit tests for `--all`, `--views`, `--out-dir`, partial failure → steps 1–2;
  `verify` bash entry `npx vitest run src/cli/commands/export.test.ts`.
- bigBank all views, one file per `c4hero views` key, one browser launch → step 4
  (real run with launch-logging wrapper) plus the step 2 unit test counting launches.
- `data` lists every file with size and per-view errors without failing the others →
  step 2 tests and the step 4 run.

**Risks.**
- Consecutive renders on one page could leak state between views (fit animation, stale
  nodes). The viewer's `waitForView(view, switched)` already handles view switches for
  the proposal export; if the real run shows wrong crops, add a settle step in the
  viewer and rebuild.
- A bigBank view could be empty and fail with "no elements"; then the Evidence wording
  needs the user's call rather than a silent skip.
- Whether a partial failure should exit 2 or 0 is a judgement call; I chose 2 so
  scripts notice, and will raise it at review.
