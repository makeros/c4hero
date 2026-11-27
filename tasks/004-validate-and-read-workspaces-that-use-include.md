---
title: "Validate and read workspaces that use !include"
id: "004"
status: completed
priority: medium
type: feature
tags: ["plugin", "cli", "dsl"]
created_at: "2026-11-27"
effort: large
touches: ["dsl/parser", "cli/session", "plugin/hooks"]
context:
  - "src/lib/dsl/lexer.ts"
  - "src/lib/dsl/parser-model.ts"
  - "src/cli/session.ts"
  - "plugins/c4hero/hooks/validate-dsl.mjs"
verify:
  - type: bash
    run: "npx vitest run src/cli"
  - type: assert
    check: "`c4hero check` on a two-file fixture joined with !include reports no errors, and `list` includes elements from both files"
  - type: assert
    check: "The post-edit hook reports a broken reference in an included workspace instead of skipping validation"
owner: dev-1
completed_at: 2026-11-27
---

# Validate and read workspaces that use !include

## Context

The CLI does not resolve `!include`, so `check` would report false unresolved references and the post-edit hook skips such workspaces entirely. Real Structurizr workspaces are often split across files.

## Goal

`check` and the read commands (`list`, `show`, `views`, `graph`) resolve `!include` of local files and directories relative to the including file, so the post-edit hook validates multi-file workspaces instead of skipping them.

Out of scope: writing changes back into included files (mutating commands keep refusing with LOSSY_FILE); remote URL includes.

## Evidence

- A fixture workspace split across two files with `!include` checks clean and `list` shows elements from both.
- Breaking a reference in such a workspace makes the hook report the error instead of 'validation skipped'.

## Tasks

- [x] Resolve local `!include` (files and directories) for read-only sessions
- [x] Keep mutating commands refusing such files with LOSSY_FILE
- [x] Check an included fragment through the workspace that includes it; auto-discover a split workspace's root
- [x] Remove the skip from the post-edit and Stop hooks
- [x] Fixture tests, docs, rebuild the bundle

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a CLI preprocessor (`src/cli/includes.ts`) that expands `!include`
directives found by the real lexer (so commented-out includes and strings are ignored)
into one source text, keeping a per-line map back to `(file, line)`. Read-only sessions
(`check`, `list`, `show`, `views`, `graph`, `export`) parse the expanded text and map
parse errors back to the file and line they came from; mutating sessions never expand and
refuse any workspace with an `!include` with LOSSY_FILE, even with `--force`, because a
rewrite would inline the included files into the main one. Rejected: teaching the parser
itself about includes, which would push file-system access into `src/lib/dsl` that the
browser app shares.

**Steps.**
1. Include expansion — new `src/cli/includes.ts` + `src/cli/includes.test.ts`. Local
   file includes inline the file; directory includes inline every `.dsl` file below it,
   recursively, in sorted order, skipping dot entries (`.dsl` only so sidecars and other
   files are never pulled in). Paths resolve relative to the including file, quotes are
   stripped, nested includes resolve relative to their own file. Problems become findings
   on the include line: missing path and include cycle (error), path outside the project
   root (error), remote URL (warning, left unresolved). Check: `npx vitest run src/cli/includes.test.ts`.
2. Sessions — `src/cli/session.ts`, `src/cli/errors.ts`. `openSession(file, { force,
   readOnly })`: read-only expands includes and its `save` throws; write mode refuses an
   `!include` in the file with a LOSSY_FILE that names the include lines and says
   `--force` cannot help. `ParseFailedError` carries structured `{ line, message, file? }`
   errors; candidates read `line N: ...` for the main file and `<rel> line N: ...` for an
   included one. Read call sites (`read.ts`, `workspace.ts` check, `export.ts`) pass
   `readOnly: true`. Check: session tests for read-with-includes, write-refusal
   with and without `--force`, mapped parse error lines.
3. `check` — `src/cli/commands/workspace.ts`. Findings gain an optional `file` (path
   relative to the workspace's directory) for errors from included files; include
   problems are reported as `include` errors/warnings. When `--file` names a fragment (no
   `workspace` block) that a workspace under the project root includes, `check` checks
   that workspace (result `file` = the workspace, `data.fragment` = the requested file,
   a warning lists any other including workspaces). Check: workspace command tests.
4. Discovery — `src/cli/discover.ts`. With several `.dsl` files and no `--file`, drop
   files included by another candidate, so a split workspace auto-discovers its root.
   Check: discover tests.
5. Hooks — `plugins/c4hero/hooks/validate-dsl.mjs`, `check-changed-dsl.mjs`. Remove the
   `!include` skip; print `file` with each error's line; report against the workspace the
   CLI actually checked; the Stop hook de-duplicates by checked workspace. Check: extend
   `src/cli/pluginStopHook.test.ts`, add a PostToolUse hook test with a split fixture.
6. Fixture, docs, bundle — a two-file fixture under `src/cli/__fixtures__/include/`, read
   command tests over it (`list` shows elements from both files), plugin README, the two
   skills and `cli-reference.md`, `dsl-syntax.md` table, CHANGELOG, plugin version 0.9.0,
   `npm run build:plugin`. Check: `npm run check`.

**Evidence mapping.**
- "Fixture split across two files checks clean and `list` shows elements from both" —
  steps 1–3 and 6 (fixture + `check`/`list` tests, plus a manual run of the built bundle).
- "Breaking a reference makes the hook report the error instead of 'validation skipped'"
  — step 5 (hook tests: broken reference in the main file and in the included fragment,
  both report the error with exit 2, and stderr never says "skipped").

**Risks.**
- Line mapping when an `!include` shares a line with other tokens: the directive runs to
  end of line, so the text before it stays on its own line; tested.
- Fragment-to-workspace lookup scans every `.dsl` under the project root; cost is a read
  and lex per file, acceptable for hooks (15 s timeout). If it proves slow, limit it to
  the fragment's directory and its ancestors.
- Structurizr's directory include also takes non-`.dsl` files; restricting to `.dsl` is a
  deliberate, documented difference.
