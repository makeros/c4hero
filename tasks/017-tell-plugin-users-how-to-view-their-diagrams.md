---
title: "Tell plugin users how to view their diagrams"
id: "017"
status: completed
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
completed_at: 2026-11-27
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

- [x] Write the README section
- [x] Add one line to the modeling skill
- [x] Check the root README's 'Use with Claude Code' links to it

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a `## See your diagrams` section to `plugins/c4hero/README.md`, right
after "What is included", covering app.c4hero.com ("Open collection" on the folder that
directly holds the `.dsl`, Chromium only, reloads CLI edits within a second) and
`npm run dev -- --workspace <dir>` in a clone (with `--terminal` on macOS/Linux). Firefox
and Safari get the single-file fallback, which does not reload. The modeling skill gets one
line in its Workflow where views change; the root README links to the new section. Rejected:
a launch command (out of scope) and duplicating the dev-server details (the root README
already has them, so the plugin README links there).

**Steps.**
1. Write the README section — `plugins/c4hero/README.md`. Facts from
   `src/components/welcome/StartupView.tsx` ("Open collection", "Open .dsl file"),
   `src/lib/folderIO.ts` (`listDSLFilesIn` lists top-level `.dsl` only),
   `src/hooks/useExternalFileReload.ts` (1 s poll, folder mode only), root `README.md`
   "Run locally" and "Agent terminal". Check: read the rendered section.
2. Add one line to the Workflow of `plugins/c4hero/skills/c4hero-modeling/SKILL.md`, after
   step 4: after creating or changing a view, tell the user how to see it, briefly, with the
   README section as the reference. Check: `grep -n "See your diagrams"` hits once.
3. Link the section from the root `README.md` "Use with Claude Code". Check: the anchor
   `#see-your-diagrams` matches the heading.
4. Release the plugin as 0.5.1 — `plugins/c4hero/.claude-plugin/plugin.json`,
   `.claude-plugin/marketplace.json`, `CHANGELOG.md` — because installed copies only pick
   up the skill change on a version bump (the 0.2.0 changelog entry states this practice).
   Not in the task's Tasks list; flagged at review.
5. `npm run check`, `taskmd verify 017`.

**Evidence mapping.**
- README section names both ways and the browser requirement → step 1.
- Modeling skill mentions it once, where views change → step 2.
- Root README links to it (Tasks item 3) → step 3.

**Risks.** None expected; docs only, no `src/cli` change, so no plugin rebuild. If the user
rejects the version bump, step 4's commit is reverted.
