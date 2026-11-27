---
title: "Review rendered views visually in /c4hero:review-model"
id: "009"
status: completed
priority: medium
type: improvement
tags: ["plugin", "command", "export"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/commands"]
context:
  - "plugins/c4hero/commands/review-model.md"
  - "plugins/c4hero/commands/export.md"
verify:
  - type: assert
    check: "On a crowded view, /c4hero:review-model reports a visual finding that refers to the exported PNG"
  - type: assert
    check: "With no Chromium-based browser, the review states the visual pass was skipped and completes"
completed_at: 2026-11-27
---

# Review rendered views visually in /c4hero:review-model

## Context

`/c4hero:review-model` judges the model from JSON. Crowded views, crossing lines and truncated labels only show in a rendering. `export` works and Claude can read PNG files.

## Goal

`/c4hero:review-model` exports each in-scope view to PNG in a temporary directory, looks at the images, and adds visual findings (too many elements, overlapping or crossing edges, unreadable labels, empty views) with suggested fixes such as splitting the view, changing the layout direction or drawing a dynamic view as a sequence.

Out of scope: changing layouts automatically.

## Evidence

- On a deliberately crowded view the review reports a visual finding that references the rendered image.
- Without a usable browser the review says the visual pass was skipped and still reports the other findings.

## Tasks

- [x] Add the export-and-look step to `review-model.md`, writing images outside the repo
- [x] Define the visual checks and their fixes
- [x] Handle a missing browser (exit 4) gracefully
- [x] Try it on a crowded view

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** `c4hero export` refuses any `--out` outside the project root, so the review cannot write images to a temporary directory today. Add a `--temp` flag to `export` that makes the CLI create a fresh directory under the OS temp dir (`mkdtemp`, `c4hero-export-*`) and write `<view>.<format>` there; the CLI picks the path, so the root guard for user-supplied paths stays intact. Then add a visual pass to `review-model.md`: export each in-scope view with `--temp`, Read the PNG, apply a fixed list of visual checks with CLI fixes, and skip the pass with a stated reason on exit 4. Rejected: allowing `--out` anywhere under the temp dir, because the command would then need `mktemp` and a second Bash permission, and it widens where Claude can write.

**Steps.**
1. `export --temp` — `src/cli/commands/export.ts`, `src/cli/commands/export.test.ts` (writes under `os.tmpdir()`, rejects `--temp` with `--out`, no temp dir left behind when the view is unknown). Check: `npx vitest run src/cli/commands/export.test.ts`.
2. Rebuild the plugin bundle — `plugins/c4hero/bin/c4hero.mjs`. Check: `npm run build:plugin`; `node plugins/c4hero/bin/c4hero.mjs export --help` shows `--temp`.
3. Visual pass in the command — `plugins/c4hero/commands/review-model.md` (export step, visual checks and fixes table, exit 4 skip, findings cite the PNG path); `plugins/c4hero/commands/export.md` mentions `--temp`. Check: read through against the Goal.
4. Release notes — plugin and marketplace to 0.6.0, `CHANGELOG.md`, `plugins/c4hero/README.md` if the command list wording needs it.
5. Try it — a fixture workspace in the scratchpad with one deliberately crowded container view (about 20 containers, dense relationships). A fresh subagent follows `review-model.md` on it with the real browser; a second run uses a wrapper `c4hero.mjs` whose `export` returns the real exit-4 no-browser failure, everything else delegated to the bundle. Record both outputs in the worklog. Then `npm run check` and `taskmd verify 009`.

**Evidence mapping.**
- Crowded view → visual finding referencing the image: steps 1–3, shown by step 5's first run.
- No usable browser → visual pass skipped, other findings still reported: step 3's exit-4 rule, shown by step 5's second run. This machine has Chrome in `/Applications`, which discovery always finds, so the missing browser is simulated with the CLI's real failure message instead of uninstalling Chrome.

**Risks.** Exporting every view of a large model is slow (one browser launch per view, a few seconds each); the command caps the pass at the in-scope views and says which it skipped if there are many. Claude may misjudge "crossing edges" from a downscaled PNG; the checks ask it to cite what it saw and keep visual findings below rule violations in severity.
