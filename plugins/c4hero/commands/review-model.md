---
description: Review the c4hero model against C4 modelling rules and its rendered views, rank the findings, and propose CLI fixes to apply on approval.
argument-hint: "[view-key]"
allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep
---

Review the c4hero model. Apply the C4 rules in the `c4hero-modeling` skill (its `references/c4-modeling-rules.md`).

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`.

Scope: `$ARGUMENTS`. If it names a view key, review that view's elements and relationships. If empty, review the whole model. Run `c4hero views` to resolve a key.

1. Run `c4hero check` and keep its parse, integrity, scope, model-health, orphan and document-link findings.
2. Read the model with `c4hero list`, `c4hero graph` and `c4hero show <ref>` as needed.
3. Review against the C4 rules: element at the right level, clear names, verb-phrase relationship labels, technology on containers and relationships, external vs internal, no orphans, views of a sensible size.
4. Visual pass: look at each in-scope view as it renders (the named view, or every view from `c4hero views`).
   - Export them in one call: `c4hero export --view <key> --format png --temp` for a named view, `c4hero export --all --format png --temp` for the whole model. `--temp` writes the images to a new directory under the OS temp directory, never into the repository.
   - Read each PNG (`data.out` for one view, each `data.exported[].out` for several) and apply the visual checks below. Judge only what the image shows, and say where in the image you saw it.
   - Exit code 4 (`EXPORT_ENV`: no usable Chromium-based browser, or the export viewer is missing) means no view can render. Stop the visual pass, do not retry, and finish the review with the other findings. Report it as one line: "Visual pass skipped: <error message>", plus `C4HERO_BROWSER=/path/to/binary` for a missing browser or reinstalling the plugin for a missing viewer.
   - Exit code 2 with `data` present means some views did not render: `data.failed` lists each with its reason (for example a view with no elements). Look at the ones in `data.exported`, and name each failed view and its reason in the report.
5. Present findings ranked by severity: errors from `check` first, then rule violations, then visual findings, then polish. Each finding gives the element, relationship or view, the problem, and the exact `c4hero` command that would fix it. A visual finding also cites the PNG path it came from. When a rule finding and a visual finding describe the same view (for example its size), merge them into one finding that cites the image, ranked with the rule violations. End with the directory the images were written to.
6. Apply nothing until the user approves. Apply only the approved fixes, then run `c4hero check` and report the result. After a fix to a view's contents or layout, export that view again with `--temp`, look at it, and say whether the problem is gone.

## Visual checks

| Check | What it looks like in the image | Suggested fix |
| --- | --- | --- |
| Crowded view | More than about 12 boxes, or boxes and text so small or dense that names are hard to read | Split by concern: `view add --type <type> --scope <ref> --key <new>` with `view update <new> --include <ref>...`, then `view update <key> --exclude <ref>...`. For one scenario, a dynamic view: `view add --type dynamic --scope <system>` and `step add`. For a container's internals, a component view |
| Crossing or overlapping edges | Lines crossing each other, lines running under boxes, several edges drawn on top of one another | Change the direction: `view update <key> --auto-layout LR` (or `TB`, whichever the current one is not). The `locked` field of `c4hero views` marks a view with saved positions; the CLI cannot re-lay it out, so suggest rearranging it in the app or splitting the view |
| Unreadable labels | Names or descriptions cut off, relationship labels overlapping lines, boxes or each other | Shorten them: `update <ref> --name <short>` or `--description <short>`, `update-rel <src>-><dst> --description <short>`. If the labels collide because of density, treat it as a crowded view |
| Empty or disconnected view | No boxes, a single box, or several boxes with no lines between them | `view update <key> --include <ref>...` to add what belongs there, or `view remove <key>`. For boxes without lines, propose the missing relationship at the level the view shows: `relate <src> <dst> --description <verb phrase>` |
| Dynamic view hard to follow | A dynamic view drawn as a diagram whose numbered steps cross or double back, usually more than about 6 steps | `view update <key> --render-as sequence`, and `--sequence-order <ref,...>` if the lifeline order reads badly |

Changing layouts automatically is not part of the review: every fix above is a proposal the user approves.
