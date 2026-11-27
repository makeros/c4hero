---
name: c4hero-modeling
description: Creates and edits C4 architecture models in Structurizr DSL (.dsl) and c4hero sidecar (.c4hero.json) files through the c4hero CLI. Use when the user mentions c4hero, Structurizr, a workspace.dsl, a .c4hero.json, C4 diagrams, an architecture diagram or model, or asks to add, rename, relate, link docs to, validate or export architecture elements and views.
---

# c4hero modeling

c4hero keeps a C4 model in a Structurizr `.dsl` file (plus an optional
`<name>.c4hero.json` sidecar holding view layout). The bundled CLI reads and
writes both through the same code the c4hero app uses, so its output is
canonical DSL with readable identifiers. Prefer it to hand edits.

## Running the CLI

Every example below abbreviates this command as `c4hero`:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs" <command> [args] [flags]
```

Claude Code substitutes `${CLAUDE_PLUGIN_ROOT}` in this file with the plugin's
absolute path before you read it. It is **not** an environment variable in
Bash, so write the resolved path into the command; do not rely on `$CLAUDE_PLUGIN_ROOT`
at run time. If the text above still shows a literal `${CLAUDE_PLUGIN_ROOT}`,
use `${CLAUDE_SKILL_DIR}/../../bin/c4hero.mjs` or the skill's base directory
plus `../../bin/c4hero.mjs`. Needs Node 22 or newer.

Every command prints one JSON object (`ok`, `command`, `file`, `changed`,
`data`, `warnings`, `error`). Add `--pretty` only for human reading. Exit codes:
0 ok, 1 usage or lookup error, 2 parse or validation error, 3 lossy file,
4 export environment, 5 internal error. `changed` is `{}` when nothing changed;
unknown flags are rejected. Full flags and shapes: [cli-reference.md](./references/cli-reference.md).

## Workflow: read, mutate, check, export

1. **Read.** `c4hero list`, `show <ref>`, `views`, `graph [<ref>]` before changing
   anything. Never assume ids; read them.
2. **Mutate.** One CLI command per change, or `apply --plan` for many (below).
   Preview any mutation with `--dry-run`: it prints a unified diff in
   `data.diff` and writes nothing.
3. **Check.** `c4hero check` after every batch of changes. Fix `errors`, then
   read `warnings` (missing descriptions or technology, orphans, missing doc
   files) and fix those that matter.
4. **Export** (only if asked). `c4hero export --view <key> --format png|svg`,
   or `--all` / `--views a,b,c` with `--out-dir <dir>` for several.
5. **Point the user to the diagram** after you create or change a view, in one
   line: open the `.dsl` file's folder at app.c4hero.com with **Open
   collection** in Chrome or Edge (it reloads changes on its own), or run
   `npm run dev -- --workspace <folder>` in a c4hero clone. Details are in the
   plugin README's "See your diagrams".

The CLI finds the workspace itself: `--file`, else `.c4hero/config.json`
(`{"workspace": "path/to/workspace.dsl"}`), else the single `.dsl` under the
git root. With several it fails `MULTIPLE_WORKSPACES` and lists them in
`error.candidates`; pass `--file`. No workspace yet: `c4hero init --template
blank|microservices|monolith|eventDriven|bigBank --file <path>`.

## Addressing

- **Elements** (`<ref>`): an identifier (`orderService`, or hierarchical
  `platform.apiGateway`), else a unique exact element name. An ambiguous name
  fails `AMBIGUOUS` with `candidates`; an unknown one fails `NOT_FOUND` with the
  closest matches.
- **Relationships** (`<relRef>`): address as `'src->dst'`, always quoted in the
  shell (an unquoted `>` is a redirect). Do **not** use `rel-N` ids: they are
  regenerated on every parse and can shift between CLI calls. When there are
  parallel edges between the same pair, the call fails `AMBIGUOUS` listing them;
  add `--match "<current description>"` to pick one.
- **Groups** (`<group>`): the path of names from the outermost group
  (`Zone/Team`), or the name alone when unique; `groups` lists every group
  with its ref and members, and `show <ref>` gives an element's `group`.

```bash
c4hero update-rel 'orderService->billingService' --match "Reads from" --description "Queries invoices from"
c4hero unrelate 'orderService->billingService' --match "Sends invoices to"
```

The user may paste references copied from the c4hero inspector. Use them as-is,
without looking the item up by name or view first: a bare identifier
(`serverA`) is an element `<ref>` (or a deployment `<ref>` for nodes and
instances), `serverA->serverB` is a `<relRef>` (quote it), and
`'api->db' --match "Reads from"` is a `<relRef>` plus its `--match`.

## Identifiers and names

New elements get `--id <ident>` or an identifier derived from the name
(`"Order Service"` becomes `orderService`), never a random id. Keep names
unique: adding a name that already exists still succeeds but is created as
`Billing Service 2` with a warning (check `warnings`). Fix the clash with
`update <ref> --name` or `rename-id <ref> <newId>`; `rename-id` rewrites every
reference. `add` places the element in the views like the app does and warns
when a view is layout-locked (the element then has no position until the user
opens the view in c4hero).

## Groups

Group elements with `group add "<name>" --members a,b [--parent <group>]`,
then `group update <group> --add-member x --remove-member y --name ...
--parent <group>|''` and `group remove <group>` (elements stay). Members
follow Structurizr: one chain of nested groups per element, so adding an
element to a group moves it out of an unrelated group (see `warnings`), and a
group holds one level only: people and systems, containers of one system, or
components of one container. In a plan: `addGroup`, `updateGroup`,
`deleteGroup`.

## Many changes at once: `apply --plan`

Write a plan file and apply it in one atomic save. New elements, views and
deployment nodes get a temporary `ref` that later operations reference;
existing ones use their real id or view key.

```json plan microservices
{ "operations": [
  { "op": "addSoftwareSystem", "ref": "stripe", "name": "Stripe", "external": true },
  { "op": "addContainer", "ref": "billing", "parent": "platform", "name": "Billing Service",
    "description": "Issues invoices", "technology": "Go", "owner": "Team Billing" },
  { "op": "addRelationship", "source": "billing", "destination": "stripe",
    "description": "Charges cards using", "technology": "HTTPS" },
  { "op": "updateRelationship", "source": "orderService", "destination": "rabbitMQ",
    "match": "Publishes order events", "interactionStyle": "Asynchronous" },
  { "op": "deleteRelationship", "source": "userService", "destination": "rabbitMQ" },
  { "op": "addView", "ref": "checkout", "viewType": "dynamic", "scope": "platform", "title": "Checkout" },
  { "op": "addStep", "view": "checkout", "from": "orderService", "to": "billing", "description": "Requests an invoice" },
  { "op": "addStep", "view": "checkout", "from": "billing", "to": "stripe", "description": "Charges the card" },
  { "op": "updateView", "view": "checkout", "renderAs": "sequence" }
] }
```

Element, relationship, group, view, step, deployment and style operations are
all available; fields per op are in [cli-reference.md](./references/cli-reference.md#apply).
Address relationships by `source` and `destination` (plus `match` with the
current description for parallel edges), never by `rel-N` id. Model operations
run first (parents before children, deletes last), then everything else in plan
order. Every entry gets a status in `data.ops` (`applied`, `skipped` or
`rejected`, with a reason) and the command exits 0 either way, so read it. A
field an op does not take, or a wrong value, rejects that op; a skipped op is
rolled back. `data.refs` maps each ref to its final id, view key or group ref. Use
`--dry-run` first.

## When the CLI refuses: `LOSSY_FILE` (exit 3)

The CLI rewrites the whole file canonically, so it refuses (exit 3) when the
file has content it would drop: comments, `!include`, `!const`/`!var`, or
unmodelled constructs such as `branding` and `terminology`.
`error.candidates` lists each finding with its line. Read commands and `check`
never refuse (findings appear as `info`). They resolve local `!include`s, so a
workspace split across files reads and checks as one; an error in an included
file carries that file in `file`.

A workspace that uses `!include` is refused even with `--force`: the CLI never
writes into included files. Skip steps 1 to 3 and hand-edit (step 4).

1. Explain to the user what would be lost, from `candidates`.
2. Ask the user which they prefer. Do not choose for them.
3. If they accept the loss, re-run with `--force` (use `--dry-run --force`
   first to show the diff).
4. Otherwise hand-edit the `.dsl` with Edit, following the `structurizr-dsl`
   skill. A hook runs `c4hero check` after every Edit or Write of a `.dsl` file
   and reports errors back. Changes made through Bash are only checked when you
   try to finish (a Stop hook checks every `.dsl` file git sees as changed), so
   after a Bash edit run `c4hero check` yourself. Both hooks resolve
   `!include`: editing an included file checks the workspace that includes it.

## Docs, properties, sidecar

- Link documents to elements or relationships with `link-doc <ref|'src->dst'>
  --path docs/x.md --title "..." [--create]`. Paths are repo-relative, end in
  `.md`/`.markdown`/`.html`/`.htm`, no `..` or hidden segments. Linking an HTML
  file also bundles its relative assets (CSS, JS, images, fonts, media) next
  to it. A missing file only warns; `--create` scaffolds markdown only and
  never overwrites.
- Typed fields (`--status`, `--owner`, `--location`, `--line-style`,
  `--interaction-style`) are stored as properties in the DSL; see
  [c4hero-conventions.md](./references/c4hero-conventions.md).
- **Never edit `.c4hero.json` by hand.** It holds view layout (pinned
  positions, locks, sequence rendering) and is written by the app and CLI. The
  CLI keeps it in sync on rename and remove.
- **Sequence diagrams.** Draw a dynamic view as a sequence diagram with
  `view update <key> --render-as sequence`, and order its lifelines with
  `--sequence-order a,b,c` (elements in the view's steps). `export` renders
  the view that way.
- New elements get no position; c4hero lays them out when the view is opened.

## Export

`export --view <key> --format png|svg [--theme light|dark] [--out <path>] [--temp]`
renders the real app in a local Chromium-based browser (Chrome, Edge, Brave,
Arc, Chromium, Vivaldi, Opera). `C4HERO_BROWSER=/path/to/binary` overrides
discovery. With none found it exits 4 with instructions. Safari or Firefox
alone are not enough. Without `--out` the file is `<viewKey>.<format>` next to
the `.dsl` file. Export never modifies the workspace.

For several views use one call, not a loop: `export --all` or
`--views a,b,c` with `--out-dir <dir>` writes `<dir>/<viewKey>.<format>` for
each in one browser session. `data.exported` lists the files, `data.failed`
the views that failed; any failure exits 2 but the other files are written.

For an architecture page next to the code use `overview [--dir <dir>]`
(or `/c4hero:docs`): it writes `<dir>/README.md` with every view's image and
element table, and re-exports only when the model changed, so a rerun leaves
no diff.

## Known limitations

- Removing a deployment environment is not supported (`deploy remove` removes
  nodes, instances and infrastructure, not an environment). Hand-edit the DSL.
- `add container`, `add component`, `move` and the element adds in `apply` can
  create a view automatically. It gets a readable key (`<scopeId>-container`,
  `<scopeId>-component`, ...), reported in `data.renamedViews`; use `views` to
  see all keys. Later operations in the same plan can already use that key.
- The CLI never computes layout; only export renders one.

## Modeling quality

Apply [c4-modeling-rules.md](./references/c4-modeling-rules.md) whenever you add
or review elements: pick the right level, name things consistently, give every
relationship a verb phrase and a technology, and keep one view per scope. Load
it before creating more than a couple of elements.
