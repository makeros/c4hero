---
title: "Review rendered views visually in /c4hero:review-model"
id: "009"
status: pending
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

- [ ] Add the export-and-look step to `review-model.md`, writing images outside the repo
- [ ] Define the visual checks and their fixes
- [ ] Handle a missing browser (exit 4) gracefully
- [ ] Try it on a crowded view

## Notes

- Source: c4hero plugin review, 2026-11-25.
