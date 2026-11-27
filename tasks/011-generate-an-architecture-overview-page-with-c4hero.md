---
title: "Generate an architecture overview page with /c4hero:docs"
id: "011"
status: completed
priority: low
type: feature
tags: ["plugin", "command", "docs", "export"]
created_at: "2026-11-27"
dependencies: ["002"]
effort: medium
touches: ["plugin/commands"]
context:
  - "plugins/c4hero/commands/export.md"
  - "plugins/c4hero/skills/c4hero-modeling/references/c4hero-conventions.md"
verify:
  - type: assert
    check: "On the bigBank template the page has a section and an existing image for every view"
  - type: assert
    check: "`c4hero check` reports no missing-document warning after the page is linked"
  - type: assert
    check: "A second run without model changes leaves the page and images unchanged"
owner: dev-1
completed_at: 2026-11-27
---

# Generate an architecture overview page with /c4hero:docs

## Context

Teams want a readable architecture document next to the code. With batch export the plugin can render every view in one call.

## Goal

`/c4hero:docs [dir]` writes `docs/architecture/README.md` (or the given directory) with each view's exported diagram, a table of its elements (name, type, technology, description, owner, status) and links to their linked documents, and links the page to the main software system with `link-doc`. Running it again updates the page in place.

Out of scope: hosting or publishing the page; HTML output.

## Evidence

- On the bigBank template the page has one section and one image per view, every image file exists, and `check` reports no missing-document warning.
- Running it again without model changes produces no diff.

## Tasks

- [x] Write `plugins/c4hero/commands/docs.md`
- [x] Export all views with the batch export
- [x] Generate the page deterministically from the model with a new `c4hero overview` CLI command, re-exporting only when the model changed
- [x] Link it with `link-doc` and check
- [x] Docs (CLI reference, skill, README, CHANGELOG), version bump and bundle rebuild

## Notes

- Source: c4hero plugin review, 2026-11-25.

## Implementation Plan

**Approach.** Add a CLI command `c4hero overview [--dir <dir>] [--format png|svg]
[--theme light|dark]` that writes `<dir>/README.md` (default `docs/architecture`) and
`<dir>/images/<viewKey>.<format>`, and a `/c4hero:docs [dir]` slash command that picks
the main software system, links the page to it with `link-doc`, runs `overview`, then
`check`. A real run showed that two exports of an unchanged bigBank model give different
PNG and SVG bytes, so "no diff on rerun" cannot rely on re-exporting. Instead `overview`
stores a fingerprint (sha256 of CLI version, format, theme, `.dsl` and sidecar bytes) in
the page's start marker, and re-exports (through the existing batch export, one browser)
only when the fingerprint changed or an image is missing. The markdown itself is always
regenerated from the model, so it is deterministic. The page link is added *before*
`overview` runs: the canvas draws a document indicator, so linking afterwards would
change the fingerprint and leave the image stale. Rejected: having the slash command's
prompt write the page from `list`/`views`/`show` output, which is neither byte-stable
nor able to avoid noisy re-exports.

**Page format.** Content outside `<!-- c4hero:overview fingerprint=<hex> -->` …
`<!-- /c4hero:overview -->` is kept; a new file gets an H1 (`<workspace name>
architecture`) above the markers; an existing file without markers gets the block
appended (with a warning). Inside: a generated-by note, the workspace description, then
per view (model order) `## <title or key>`, key/type/scope line, view description, the
image (or "not rendered: <reason>"), and a table Element | Type | Technology |
Description | Owner | Status | Documents (sorted by type, then name; documents as links
relative to the page; cells escaped). Images the previous block referenced that are no
longer views, and stale images of views that failed to render, are deleted so a rerun
cannot pick them up. A warning when no element links to the page.

**Steps.**
1. `src/cli/commands/overview.ts` (+ registration in `commands/index.ts`): flags,
   dir checks (inside project root, no hidden segment, not a file), fingerprint, marker
   parsing, export via `createExportCommand(deps).run`, markdown rendering, writes.
   `src/cli/commands/overview.test.ts` with fake export deps: first run exports every
   view and writes one section and one image per view; second run exports nothing and
   the page is byte-identical; a model change re-exports; a missing image re-exports
   only that view; content outside markers kept; a failed view shows its reason and has
   no image; docs links relative; removed view's image deleted. Check:
   `npx vitest run src/cli/commands/overview.test.ts`.
2. `plugins/c4hero/commands/docs.md`, CLI reference, `c4hero-modeling` SKILL.md,
   plugin README, CHANGELOG, plugin version 0.10.0. Check: read through.
3. `npm run build:plugin`, commit the bundle. Real run in a temp git dir with the bigBank
   template, following the slash command's steps with the built CLI: `link-doc
   internetBanking --path docs/architecture/README.md`, `overview`, `check`; then commit
   and run it again and `git status --porcelain` must be empty. Check: one section and
   one image per `views` key, all image files exist, no `missing-document` warning.
4. `npm run check`, `taskmd verify 011`.

**Evidence mapping.**
- One section and one image per view, every image exists, no missing-document warning
  → step 1 tests and the step 3 real run.
- Rerun without model changes gives no diff → fingerprint reuse (step 1 test) and the
  step 3 `git status` check.

**Risks.**
- `link-doc` on an unchanged link might still rewrite the sidecar bytes and change the
  fingerprint; the step 3 rerun shows it. If so, the fingerprint will drop the page's
  own link from the sidecar input instead.
- Deployment views list deployment nodes and instances, not model elements; their
  table rows use the node's own fields or the instanced element's (a guess about
  what is most useful, kept simple).
- The CLI command makes this larger than a pure prompt command, but stays within a
  medium effort.
