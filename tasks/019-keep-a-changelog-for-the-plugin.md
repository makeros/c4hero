---
title: "Keep a changelog for the plugin"
id: "019"
status: completed
priority: low
type: docs
tags: ["plugin", "docs"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/docs", "ci"]
context:
  - "CHANGELOG.md"
  - "plugins/c4hero/.claude-plugin/plugin.json"
  - "scripts/check-plugin-version.mjs"
verify:
  - type: bash
    run: "node scripts/check-plugin-version.mjs"
  - type: bash
    run: "grep -q '## \\[0.2.0\\]' plugins/c4hero/CHANGELOG.md"
owner: dev-1
completed_at: 2026-11-27
---

# Keep a changelog for the plugin

## Context

Plugin changes are mixed into the app's CHANGELOG (for example 'Claude Code plugin 0.2.0' under Fixed), so plugin users cannot see what changed between plugin versions.

## Goal

`plugins/c4hero/CHANGELOG.md` (Keep a Changelog format) has an entry for each plugin version starting with 0.1.0 and 0.2.0, the release steps (bump `plugin.json`, `marketplace.json` and the changelog) are written down, and `scripts/check-plugin-version.mjs` also fails when the current version has no changelog entry.

Out of scope: automating releases.

## Evidence

- The changelog has a 0.2.0 entry.
- The version check fails when the plugin version has no changelog heading.

## Tasks

- [x] Write `plugins/c4hero/CHANGELOG.md` from the app changelog and git history
- [x] Document the release steps
- [x] Extend `check-plugin-version.mjs`
- [x] Link the changelog from the plugin README

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add `plugins/c4hero/CHANGELOG.md` in Keep a Changelog 1.1.0 format with one
dated `## [x.y.z] - YYYY-MM-DD` section per plugin version 0.1.0–0.9.0, written from the
root CHANGELOG's "Claude Code plugin" entries and, for 0.1.0, the commit that added the
plugin (2a978dd); dates are the commits that set each version in `plugin.json`. The release
steps go in a new "Releasing the Claude Code plugin" section of `CONTRIBUTING.md`, because
they are for maintainers, not plugin users; the plugin README only links the changelog.
`check-plugin-version.mjs` gains a check for a `## [<version>]` heading in the plugin
changelog, so CI (which already runs it) fails on a bump without an entry. The root
CHANGELOG's existing plugin entries stay as they are: rewriting app history is out of scope.

**Steps.**
1. Write the plugin changelog — `plugins/c4hero/CHANGELOG.md`. Check: one heading per
   version in `git log --follow -- plugins/c4hero/.claude-plugin/plugin.json`.
2. Extend the version check — `scripts/check-plugin-version.mjs`. Check: passes on 0.9.0;
   fails on a scratch copy whose `plugin.json` and `marketplace.json` say 0.9.1.
3. Document the release steps and link the changelog — `CONTRIBUTING.md`,
   `plugins/c4hero/README.md`. Check: links resolve to existing files.
4. Final checks: `npm run check`, `taskmd verify 019`.

**Evidence mapping.**
- "The changelog has a 0.2.0 entry" and verify `grep -q '## \[0.2.0\]'` — step 1.
- "The version check fails when the plugin version has no changelog heading" and verify
  `node scripts/check-plugin-version.mjs` — step 2 (the failing case shown on a scratch copy).

**Risks.** None significant. Root CHANGELOG entries for 0.3.0–0.9.0 sit under
`[Unreleased]` and mix CLI changes in; the plugin changelog keeps the plugin-visible parts
(commands, skills, hooks, bundled CLI) and may restate CLI changes the plugin ships.
