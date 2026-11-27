---
title: "Tell plugin users how to view their diagrams"
id: "017"
status: pending
priority: medium
type: docs
tags: ["plugin", "docs"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/docs"]
context:
  - "plugins/c4hero/README.md"
  - "README.md"
  - "docs/FEATURES.md"
verify:
  - type: bash
    run: "grep -q 'See your diagrams' plugins/c4hero/README.md"
  - type: assert
    check: "The section covers app.c4hero.com and the local dev server, with browser requirements"
  - type: assert
    check: "c4hero-modeling tells the agent to point the user to it after changing views"
---

# Tell plugin users how to view their diagrams

## Context

The plugin README and skills explain editing and exporting, but not how to open the model in the app: app.c4hero.com with a folder opened in a Chromium browser, or `npm run dev -- --workspace <dir>` in a clone (optionally with the agent terminal).

## Goal

The plugin README has a 'See your diagrams' section covering both ways and their browser requirements, and the modeling skill tells the agent to point the user there after it creates or changes views.

Out of scope: a new command that launches the app.

## Evidence

- The README section exists and names both ways and the browser requirement.
- The modeling skill mentions it once, at the point where views change.

## Tasks

- [ ] Write the README section
- [ ] Add one line to the modeling skill
- [ ] Check the root README's 'Use with Claude Code' links to it

## Notes

- Source: c4hero plugin review, 2026-11-25.
