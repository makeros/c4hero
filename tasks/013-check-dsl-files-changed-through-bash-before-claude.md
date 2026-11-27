---
title: "Check .dsl files changed through Bash before Claude stops"
id: "013"
status: pending
priority: high
type: improvement
tags: ["plugin", "hook"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/hooks"]
context:
  - "plugins/c4hero/hooks/hooks.json"
  - "plugins/c4hero/hooks/validate-dsl.mjs"
verify:
  - type: assert
    check: "Breaking a .dsl file with sed through Bash makes the Stop hook return the check errors"
  - type: assert
    check: "With no modified .dsl files the hook exits 0 with no output in under 200 ms"
---

# Check .dsl files changed through Bash before Claude stops

## Context

`validate-dsl.mjs` runs only after Edit, Write or MultiEdit. In auto mode `.dsl` files are often changed with sed, heredocs or scripts, which skip validation.

## Goal

A Stop hook runs `c4hero check --fast` on every `.dsl` file that git reports as modified and returns errors to Claude the way the edit hook does. It never blocks on a CLI failure and skips workspaces that use `!include`.

Out of scope: files outside the git repository.

## Evidence

- After a sed edit that breaks a `.dsl` file, Claude receives the check errors before it finishes.
- With no modified `.dsl` files the hook exits silently and quickly.

## Tasks

- [ ] Write the Stop hook script (git status for modified .dsl, then check --fast)
- [ ] Register it in `hooks.json`
- [ ] Make sure it cannot loop (respect `stop_hook_active`)
- [ ] Test with sample payloads and document it

## Notes

- Source: c4hero plugin review, 2026-11-25.
