---
title: "Check .dsl files changed through Bash before Claude stops"
id: "013"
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
verify:
  - type: assert
    check: "Breaking a .dsl file with sed through Bash makes the Stop hook return the check errors"
  - type: assert
    check: "With no modified .dsl files the hook exits 0 with no output in under 200 ms"
completed_at: 2026-11-27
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

- [x] Write the Stop hook script (git status for modified .dsl, then check --fast)
- [x] Register it in `hooks.json`
- [x] Make sure it cannot loop (respect `stop_hook_active`)
- [x] Test with sample payloads and document it

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a second hook script, `plugins/c4hero/hooks/check-changed-dsl.mjs`, registered under `Stop` in `hooks.json`. It exits at once when `stop_hook_active` is true, asks git (in the payload's `cwd`) for modified, added, renamed and untracked `.dsl` files, runs `c4hero check --fast --file` on each one that does not use `!include`, and on errors exits 2 with the same stderr format as `validate-dsl.mjs`, which for a Stop hook keeps Claude working and shows it the errors. Any git or CLI failure, timeout or unparseable output exits 0. I rejected tracking Bash commands with a PostToolUse `Bash` matcher: parsing shell commands to find written files is unreliable, while git status sees every change regardless of the tool.

**Steps.**
1. Write the Stop hook script — `plugins/c4hero/hooks/check-changed-dsl.mjs`. Git: `rev-parse --show-toplevel` plus `status --porcelain=v1 -z --untracked-files=all`, rename entries handled, deleted files dropped. An overall time budget (about 20 s) stops checking further files and fails open. Check: run it by hand against a scratch git repo with a broken and a clean `.dsl`.
2. Register it in `hooks.json` under `Stop` with a 30 s timeout — `plugins/c4hero/hooks/hooks.json`. Check: `node -e` parses the JSON.
3. Automated tests with sample payloads — `src/cli/pluginHooks.test.ts` (node environment, spawns the script in temp git repos): broken file via a non-Edit write → exit 2 with the error and line; clean repo → exit 0, empty output, under 200 ms; `stop_hook_active: true` → exit 0 silently; `!include` workspace → skipped, exit 0; not a git repo → exit 0; unmodified committed broken file → not reported. Check: `npx vitest run src/cli/pluginHooks.test.ts`.
4. Document it and release — `plugins/c4hero/README.md` (hook section), `plugins/c4hero/skills/c4hero-modeling/SKILL.md` and `plugins/c4hero/skills/structurizr-dsl/SKILL.md` (they say Bash edits are never checked), `plugins/c4hero/skills/c4hero-modeling/references/cli-reference.md` if it names the hooks, bump the plugin to 0.3.0 in `plugin.json` and `.claude-plugin/marketplace.json`, and add a CHANGELOG entry. Check: `node scripts/check-plugin-version.mjs`, `npm run check`.
5. Manual end-to-end check of the Evidence: break a `.dsl` with sed in a scratch repo and feed the hook a real Stop payload; time the clean case.

**Evidence mapping.**
- "After a sed edit that breaks a `.dsl` file, Claude receives the check errors before it finishes" / verify assert 1 → steps 1–3 (exit 2 + stderr from a Stop hook is shown to Claude and blocks stopping), shown by the step 3 test and step 5.
- "With no modified `.dsl` files the hook exits silently and quickly" / verify assert 2 (exit 0, no output, under 200 ms) → step 1 (only two git calls when nothing matches), measured in the step 3 test and step 5.

**Risks.**
- A `.dsl` that was already broken before the session (the user's own work in progress) is reported on every turn's stop. `stop_hook_active` limits this to one extra round per turn; the message says which file, so Claude can tell the user. If this proves noisy, a follow-up could remember reported file hashes per session.
- Claude Code's Stop hook payload or exit-code semantics differ from what I expect (exit 2 → stderr to Claude). I will confirm against the hooks docs before relying on it and switch to the JSON `{"decision":"block","reason":...}` form if needed.
- Large repos: `git status` with `--untracked-files=all` can be slow; git's own speed is the floor, and the timeout fails open.
- Subagents (`architecture-modeler`) also write through Bash; their changes are caught by the parent's Stop hook, so `SubagentStop` is left out of scope.
