---
title: "Block hand edits to .c4hero.json with a PreToolUse hook"
id: "012"
status: completed
priority: high
type: improvement
tags: ["plugin", "hook"]
created_at: "2026-11-27"
effort: small
touches: ["plugin/hooks"]
context:
  - "plugins/c4hero/hooks/hooks.json"
  - "plugins/c4hero/hooks/validate-dsl.mjs"
  - "plugins/c4hero/README.md"
verify:
  - type: assert
    check: "An Edit tool call on a *.c4hero.json file is denied with a message naming `view update` and `apply`"
  - type: assert
    check: "Edits to .dsl and other files are not affected"
  - type: assert
    check: "plugins/c4hero/README.md describes the hook"
completed_at: 2026-11-27
---

# Block hand edits to .c4hero.json with a PreToolUse hook

## Context

The skills say never to edit the `.c4hero.json` sidecar by hand, but nothing enforces it. A bad edit corrupts layout, locks or the sequence order of dynamic views.

## Goal

The plugin's hooks deny Edit, Write and MultiEdit on `*.c4hero.json` with a message that points to the CLI commands that change it (`view update`, `apply`), while the CLI and the app keep writing it.

Out of scope: blocking writes made through Bash.

## Evidence

- Feeding the hook an Edit payload for `x.c4hero.json` returns a deny decision with the message; a `.dsl` edit passes through.
- The plugin README's hook section describes the new hook.

## Tasks

- [x] Add a PreToolUse hook script and register it in `hooks.json`
- [x] Return a deny decision with guidance
- [x] Test it with sample payloads
- [x] Document it in the plugin README

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add `plugins/c4hero/hooks/guard-sidecar.mjs`, a PreToolUse hook on
`Edit|Write|MultiEdit` that reads `tool_input.file_path` and, for a path ending in
`.c4hero.json`, prints a `hookSpecificOutput` JSON with `permissionDecision: "deny"` and a
reason naming `view update --render-as/--sequence-order` and `apply --plan`. Any other path,
or an unreadable payload, exits 0 with no output (fail open, as `validate-dsl.mjs` does). The
CLI and the app write the file with `fs`, not through Claude's tools, so they are unaffected.
Rejected: exit 2 with stderr — the JSON decision is the documented deny form and lets the
reason reach Claude verbatim without being treated as a hook error.

**Steps.**
1. Hook script and registration — `plugins/c4hero/hooks/guard-sidecar.mjs`,
   `plugins/c4hero/hooks/hooks.json` (new `PreToolUse` entry). Check: pipe sample payloads
   into the script by hand.
2. Test with sample payloads — `src/cli/guardSidecarHook.test.ts` (vitest, node
   environment) spawns the script with Edit/Write/MultiEdit payloads for `x.c4hero.json`
   (deny + message), a `.dsl` edit and a malformed payload (no output, exit 0). Check:
   `npx vitest run src/cli/guardSidecarHook.test.ts`.
3. Document it — `plugins/c4hero/README.md` hook bullet. Check: read the section.
4. `npm run check`, `taskmd verify 012`.

**Evidence mapping.**
- Deny on `x.c4hero.json` Edit, pass-through on `.dsl` → steps 1–2 (test asserts both).
- README hook section describes the new hook → step 3.

**Risks.** The PreToolUse JSON output shape could differ from what this Claude Code version
expects; the script follows the documented `hookSpecificOutput.permissionDecision` form. No
bundle rebuild is needed: hooks are not bundled by `build:plugin`.
