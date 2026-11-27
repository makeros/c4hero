---
title: "Validate and read workspaces that use !include"
id: "004"
status: pending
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

- [ ] Resolve local `!include` (files and directories) for read-only sessions
- [ ] Keep mutating commands refusing such files with LOSSY_FILE
- [ ] Remove the skip from the post-edit hook
- [ ] Fixture tests, docs, rebuild the bundle

## Notes

- Source: c4hero plugin review, 2026-11-25.
