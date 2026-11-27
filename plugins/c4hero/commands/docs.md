---
description: Write or update an architecture overview page (docs/architecture/README.md by default) with every view's diagram and a table of its elements, and link it to the main software system.
argument-hint: "[dir] [svg]"
allowed-tools: Bash(node *c4hero.mjs*), Read
---

Generate the architecture overview page. The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`.

Arguments: `$ARGUMENTS`, meaning an optional directory for the page (default `docs/architecture`, relative to the repository root) and an optional `svg` (default `png`; SVG files of large views are very large, so suggest PNG). `DIR` below is that directory and `PAGE` is `DIR/README.md`, both repository-root-relative.

Run every command from the repository root. Do not write the page yourself: `c4hero overview` generates it from the model, so a rerun on an unchanged model changes nothing.

1. Pick the main software system: run `c4hero list --type softwareSystem`. If exactly one has no `external: true`, use it. Otherwise run `c4hero views` and use the internal system that is the `scope` of the most `container` and `systemContext` views. If that still leaves a tie or nothing, list the internal systems and ask the user which one the page belongs to.
2. Link the page first, so the exported diagrams already show the system's document indicator: `c4hero link-doc <system> --path PAGE --title "Architecture overview"`. On the first run it warns that the file is missing; the next step creates it. On later runs it changes nothing.
3. `c4hero overview --dir DIR` (add `--format svg` if asked). It exports, in one browser session, only the views whose image is missing or whose model changed since the page was last generated, and rewrites the generated block of `PAGE`. Text outside the `c4hero:overview` comments is kept.
4. `c4hero check`. There must be no `missing-document` warning for `PAGE`.
5. Report: `data.pagePath`, how many views were `exported` and `reused` (`data.views[].rendered`), every `failed` view with its `reason`, `data.removedImages`, whether the page changed (`data.written`), and any `check` errors or warnings. Exit code 4 (`EXPORT_ENV`) means no usable Chromium-based browser was found or the plugin's export viewer is missing, and no page was written: relay the message, mention that `C4HERO_BROWSER=/path/to/binary` selects a browser, and for a missing viewer suggest reinstalling the plugin.
