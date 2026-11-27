---
title: "Keep a changelog for the plugin"
id: "019"
status: pending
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

- [ ] Write `plugins/c4hero/CHANGELOG.md` from the app changelog and git history
- [ ] Document the release steps
- [ ] Extend `check-plugin-version.mjs`
- [ ] Link the changelog from the plugin README

## Notes

- Source: c4hero plugin review, 2026-11-25.
