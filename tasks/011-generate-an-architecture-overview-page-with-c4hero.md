---
title: "Generate an architecture overview page with /c4hero:docs"
id: "011"
status: pending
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

- [ ] Write `plugins/c4hero/commands/docs.md`
- [ ] Export all views with the batch export
- [ ] Generate the page deterministically from `list`, `views` and `show`
- [ ] Link it with `link-doc` and check

## Notes

- Source: c4hero plugin review, 2026-11-25.
