---
description: Review the c4hero model against C4 modelling rules and its rendered views, rank the findings with the model's health score, ask you for missing descriptions, owners and statuses, and apply fixes and answers on approval.
argument-hint: "[view-key]"
allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep, Write, AskUserQuestion
---

Review the c4hero model. Apply the C4 rules in the `c4hero-modeling` skill (its `references/c4-modeling-rules.md`).

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`.

Scope: `$ARGUMENTS`. If it names a view key, review that view's elements and relationships. If empty, review the whole model. Run `c4hero views` to resolve a key.

1. Run `c4hero check` and keep its errors and warnings: parse, integrity, scope, model health (`missing-*`), orphans and document links. Keep `data.health` (`pct`, `filled`, `total`) as the health before. It measures names, descriptions, technologies and relationship labels of the whole model, even when the scope is one view.
2. Read the model with `c4hero list`, `c4hero graph` and `c4hero show <ref>` as needed. `list` gives each element's `description`, `owner`, `status` and `external` when set; a missing key means unset.
3. Review against the C4 rules: element at the right level, clear names, verb-phrase relationship labels, technology on containers and relationships, external vs internal, no orphans, views of a sensible size.
4. Visual pass: look at each in-scope view as it renders (the named view, or every view from `c4hero views`).
   - Export them in one call: `c4hero export --view <key> --format png --temp` for a named view, `c4hero export --all --format png --temp` for the whole model. `--temp` writes the images to a new directory under the OS temp directory, never into the repository.
   - Read each PNG (`data.out` for one view, each `data.exported[].out` for several) and apply the visual checks below. Judge only what the image shows, and say where in the image you saw it.
   - Exit code 4 (`EXPORT_ENV`: no usable Chromium-based browser, or the export viewer is missing) means no view can render. Stop the visual pass, do not retry, and finish the review with the other findings. Report it as one line: "Visual pass skipped: <error message>", plus `C4HERO_BROWSER=/path/to/binary` for a missing browser or reinstalling the plugin for a missing viewer.
   - Exit code 2 with `data` present means some views did not render: `data.failed` lists each with its reason (for example a view with no elements). Look at the ones in `data.exported`, and name each failed view and its reason in the report.
5. Open the report with `Model health: <pct>% (<filled>/<total>)`. Then present findings ranked by severity: errors from `check` first, then rule violations, then visual findings, then polish. Each finding gives the element, relationship or view, the problem, and the exact `c4hero` command that would fix it. When the fix needs a value neither the model nor the code shows (a technology, a protocol), put a `<placeholder>` in the command and say the user must supply it. A visual finding also cites the PNG path it came from. When a rule finding and a visual finding describe the same view (for example its size), merge them into one finding that cites the image, ranked with the rule violations. End with the directory the images were written to. Missing element descriptions, owners and statuses are not findings with an invented fix: only the user knows them. Count them in one line ("3 elements without a description, 4 without an owner, 5 without a status: the interview below asks for them").
6. Interview: ask the user for the missing descriptions, owners and statuses in scope, as the Interview section below describes. Start it right after the report, without waiting for a reply to the findings.
7. After the interview, ask which fixes from step 5 to apply: one AskUserQuestion call, header `Fixes`, `multiSelect: true`, one option per finding, or per group of findings (by severity or kind) when there are more than four; the user can list finding numbers under Other. A fix with a `<placeholder>` is applied only with the value the user gives. Apply nothing the user has not approved.
8. Apply:
   - The interview answers in one plan, as the Interview section describes.
   - Then only the approved fixes. After a fix to a view's contents or layout, export that view again with `--temp`, look at it, and say whether the problem is gone.
9. Run `c4hero check` and report the result, with `Model health: <before>% → <after>% (<filled before>/<total before> → <filled after>/<total after>)`, and how many owners and statuses were set (they do not count towards health). If nothing was applied, say so and report the health once.

## Interview

The gaps, limited to the scope (the view's elements, or the whole model):

- **Description**: every element `check` reports as `missing-description`, people and external systems included.
- **Owner**: internal software systems and containers (not people, not `external: true`) without an `owner` in `list`.
- **Status**: the same elements without a `status`.

With no gaps, say so in one line and skip the interview. Ask descriptions first (they raise the health score), then owners, then statuses. Ask owner and status once per software system for the system and its containers that lack it, naming them ("Who owns Shop and its containers Web App, Order API and Email Worker?"); the answer applies to all of them, and a typed answer that splits them ("api: Team Orders, rest: Team Web") is applied as given. After 10 questions, ask once whether to continue with the remaining gaps, saying how many there are.

Ask one gap per AskUserQuestion call, one question per call, never several at once. Every question offers the suggested answers the table below allows, then **Skip**, then **Stop interview** where there is room; the user can always type their own answer under Other, and typing "stop" there also ends the interview. When there is nothing to suggest (no owners in the model and no `CODEOWNERS`), say so in the question and ask the user to type the answer under Other.

| Gap | Header | Suggested answers |
| --- | --- | --- |
| Description | `Description` | One or two one-sentence drafts of what the element does, built only from what the model and the code you read show: its name, type, technology, relationships and linked documents. The option label is a short form of the draft, the option description is the exact sentence that will be written. Never add facts the model and code do not show |
| Owner | `Owner` | Owners already in the model, the parent's and siblings' first, then teams from a `CODEOWNERS` file (`.github/`, `docs/` or the repository root) for the element's code path when one exists; at most two |
| Status | `Status` | `Live`, `Planned`, `Deprecated` (mark one "(Recommended)" only when the model or code shows it, for example a `Deprecated` tag), then Skip; end by typing "stop" under Other |

A skipped gap stays as it is. Nothing is written during the interview: a description draft is written only when the user picks it or types their own.

Apply the answers in one plan, after step 7:

1. Write the plan JSON to a file outside the repository (a temporary directory or the scratchpad), one `updateElement` per element with every answered field: `{ "operations": [ { "op": "updateElement", "id": "<id>", "description": "<text>", "owner": "<owner>", "status": "Live" } ] }`.
2. `c4hero apply --plan <file> --dry-run` and summarise the diff in a few lines.
3. `c4hero apply --plan <file>`. The answers are the user's approval, so do not ask again. Read `data.ops` and report any `skipped` or `rejected` entry with its reason.

If every gap was skipped, there is no plan.

## Visual checks

| Check | What it looks like in the image | Suggested fix |
| --- | --- | --- |
| Crowded view | More than about 12 boxes, or boxes and text so small or dense that names are hard to read | Split by concern: `view add --type <type> --scope <ref> --key <new>` with `view update <new> --include <ref>...`, then `view update <key> --exclude <ref>...`. For one scenario, a dynamic view: `view add --type dynamic --scope <system>` and `step add`. For a container's internals, a component view |
| Crossing or overlapping edges | Lines crossing each other, lines running under boxes, several edges drawn on top of one another | Change the direction: `view update <key> --auto-layout LR` (or `TB`, whichever the current one is not). The `locked` field of `c4hero views` marks a view with saved positions; the CLI cannot re-lay it out, so suggest rearranging it in the app or splitting the view |
| Unreadable labels | Names or descriptions cut off, relationship labels overlapping lines, boxes or each other | Shorten them: `update <ref> --name <short>` or `--description <short>`, `update-rel <src>-><dst> --description <short>`. If the labels collide because of density, treat it as a crowded view |
| Empty or disconnected view | No boxes, a single box, or several boxes with no lines between them | `view update <key> --include <ref>...` to add what belongs there, or `view remove <key>`. For boxes without lines, propose the missing relationship at the level the view shows: `relate <src> <dst> --description <verb phrase>` |
| Dynamic view hard to follow | A dynamic view drawn as a diagram whose numbered steps cross or double back, usually more than about 6 steps | `view update <key> --render-as sequence`, and `--sequence-order <ref,...>` if the lifeline order reads badly |

Changing layouts automatically is not part of the review: every fix above is a proposal the user approves.
