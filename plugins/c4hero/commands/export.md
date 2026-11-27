---
description: Export one, several or all c4hero views to PNG or SVG files using a local Chromium-based browser.
argument-hint: "<view-key>[,<view-key>...] | all [png|svg]"
allowed-tools: Bash(node *c4hero.mjs*), Read
---

Export views. The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`.

Arguments: `$ARGUMENTS`, meaning `all`, one view key, or several keys (comma- or space-separated), then an optional format (default `png`).

1. If no key or `all` is given, or a key does not exactly match one view key, run `c4hero views --pretty`. List the keys and ask the user which ones. Do not guess between several matches.
2. Run one command, never one call per view:
   - one key: `c4hero export --view <key> --format <png|svg>`. Add `--out <path>` only if the user asked.
   - several keys: `c4hero export --views <a,b,c> --format <png|svg>`.
   - `all`: `c4hero export --all --format <png|svg>`.
   With several keys or `all`, add `--out-dir <dir>` if the user named a folder; otherwise the files go next to the `.dsl` file. Add `--theme dark` only if the user asked, and `--temp` (write to a new directory under the OS temp directory instead of the repository, in place of `--out` or `--out-dir`) only if the user asked.
3. Report the output path, or for several views every path in `data.exported` and every view in `data.failed` with its reason. Exit code 2 with `data` present means some views failed and the others were written; say which. Exit code 4 (`EXPORT_ENV`) means either no usable Chromium-based browser was found, or the plugin's export viewer is missing. Relay the message. For a missing browser, mention that `C4HERO_BROWSER=/path/to/binary` selects one; for a missing viewer, suggest reinstalling the plugin.
