# c4hero CLI reference

Invoke as `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs" <command> ...` (abbreviated `c4hero` here). Source of truth: `c4hero help` and `c4hero help <command>`.

## Contents

- Output and errors
- Global behaviour
- Workspace commands: init, check, apply
- Read commands: list, show, views, graph, groups
- Element commands: add, update, remove, rename-id, move
- Relationship commands: relate, update-rel, unrelate
- Group commands: group
- Document commands: link-doc, unlink-doc
- View commands: view, style, step
- Deployment: deploy
- Export: export, overview
- Utility: version, help

## Output and errors

One JSON object on stdout: `{ ok, command, file?, changed?, data?, warnings[], error? }`.

- `changed`: `{ elements?: string[], relationships?: string[], views?: string[], styles?: string[], groups?: string[] }`. Every mutating command returns it, and it lists only what the save actually changed: `{}` when the file and sidecar came out identical (re-running the same command, a no-op update). On `--dry-run` it shows what would change. Relationships appear as `src->dst` (or a `rel-N` id when linked by id); `styles` entries are `element:<tag>` or `relationship:<tag>`; `groups` entries are group refs (a removed group by its former path).
- `warnings`: strings (name clash, layout-locked view, missing doc file, rejected plan operations).
- `error`: `{ code, message, candidates? }`.
- `--pretty` prints human-readable text instead of JSON. Never parse `--pretty`.

| Exit | Codes | Meaning |
| --- | --- | --- |
| 0 | | ok |
| 1 | `USAGE`, `UNKNOWN_COMMAND`, `NOT_FOUND`, `AMBIGUOUS`, `MULTIPLE_WORKSPACES` | bad arguments or lookup; `candidates` lists alternatives (closest matches, ambiguous matches or the `.dsl` files found) |
| 2 | `PARSE_FAILED`, `VALIDATION` | DSL has parse errors (`candidates` = `line N: ...`), or the operation is invalid (e.g. moving a container into a container, an invalid or already used `--id`) |
| 3 | `LOSSY_FILE` | rewrite would drop comments, `!const`/`!var`, `branding`, `terminology` and similar; `candidates` = findings with lines. `--force` overrides. A workspace with `!include` is always refused, even with `--force` (the CLI never writes into included files) |
| 4 | `EXPORT_ENV` | no usable Chromium-based browser, or the plugin's export viewer is missing (reinstall the plugin) |
| 5 | `INTERNAL` | unexpected failure (a bug or an unhandled filesystem error); still one JSON object, never a stack trace. `C4HERO_DEBUG=1` prints the stack to stderr |

## Global behaviour

- Global flags: `--pretty`, `--file <dsl>`, `--help`.
- Workspace discovery: `--file`, else `.c4hero/config.json` `{"workspace": "..."}`, else the single `.dsl` under the git root (skips `node_modules`, `dist*`, dot-dirs, and files another `.dsl` there `!include`s). Several found: `MULTIPLE_WORKSPACES`.
- `!include`: read commands, `check` and `export` resolve local `!include <file|directory>` relative to the including file. A directory includes every `.dsl` file below it, recursively, in path order. Paths must stay inside the git root. Remote (URL) includes are not resolved. A missing, cyclic or out-of-root include fails read commands with `PARSE_FAILED` and is an `include` error in `check`.
- Unknown flags are rejected with `USAGE`: the message names them and `candidates` lists every flag the command accepts (`c4hero help <command>` lists them too). A typo such as `--descripton` never silently does nothing.
- Boolean flags (`--dry-run`, `--force`, `--external`, `--create`, `--fast`, `--overwrite`, `--response`, `--all`, `--temp`) are on when present and off for `--flag=false`.
- Every mutating command takes `--dry-run` (no write; unified diff in `data.diff`) and `--force` (accept `LOSSY_FILE`). Writes are atomic (temp file plus rename); the sidecar is written next to the `.dsl` as `<name>.c4hero.json` only when it has data.
- Read commands (`list`, `show`, `views`, `graph`, `check`) never fail with `LOSSY_FILE`. A file with parse errors makes `list`/`show`/etc. exit 2 `PARSE_FAILED`; `check` reports the errors instead.
- Relationship refs: `'src->dst'` (quote it) or a `rel-N` id (unstable, avoid). Parallel edges: `--match "<description>"`.
- Repeated flags (`--add-tag a --add-tag b`) are allowed where shown with `...`.

## Workspace

### init
`c4hero init --template blank|microservices|monolith|eventDriven|bigBank [--name <name>] [--file <dsl>] [--overwrite]`
Creates a workspace from a template. Data: `{ template, name, sidecar }`. Refuses to replace an existing file without `--overwrite`, and a `--file` outside the project root (git root of the cwd, else the cwd) with `USAGE`.

### check
`c4hero check [--fast] [--file <dsl>]`
Data: `{ errors[], warnings[], info[], health: { filled, total, pct, gaps } | null }`. Each entry has `kind`, `message`, optional `id`/`line`, and `file` (relative to the workspace file's directory) when the line is in an included file. Kinds seen: `parse`, `include` (a missing, cyclic or out-of-root `!include` is an error, a remote one a warning), `not-a-workspace` (warning), `missing-description`, `missing-technology`, `missing-relationship-label`, `orphan`, `missing-document`, `lossy-*` (info). `ok` is false when `errors` is non-empty: exit 2 `PARSE_FAILED` when they are parse errors, exit 2 `VALIDATION` for integrity or scope errors. `--fast` runs parse plus integrity only. `--file` naming a fragment (a file with no `workspace` block) checks the workspace under the git root that includes it: `file` is that workspace and `data.fragment` the file you named; when several include it, the first in path order is checked and a warning names the others. The post-edit hook runs the full check, blocks only on `errors` and notes `lossy-*` info without blocking. The Stop hook runs `--fast` on every `.dsl` file git reports as changed and blocks only on `errors`.

### apply
`c4hero apply --plan <file.json> [--file <dsl>] [--dry-run] [--force]`
Applies a plan `{ "operations": [...] }` in one atomic save. Data: `{ applied, skipped, ops[], rejected[{index,reason}], refs{}, saved, renamedViews?, diff? }`. `saved` is `false` on `--dry-run`. Exit 0 even when operations are skipped or rejected, so always read `ops`.

- **Validation first.** An operation with an unknown op, a field it does not take, a field of the wrong type or value, missing required fields, or a `ref` that is already an id, view key or earlier ref is `rejected` and never runs. The reason names the problem.
- **Order.** Model operations (`addPerson`, `addSoftwareSystem`, `addContainer`, `addComponent`, `addRelationship`, `updateElement`, `deleteElement`) run first in dependency order: parents before children, relationships after elements, deletes last. New elements then get readable ids, and views the adds created get their readable keys. All other operations run after that, in plan order.
- **Skips.** An operation that cannot run (unknown element, ambiguous relationship, view of the wrong type) is `skipped` with the reason, and any change it made is rolled back. The rest of the plan still applies.
- **Refs.** A `ref` names a new element, view, group or deployment element for later operations. Any field that takes an element, view or node accepts a real id, an earlier `ref`, or (for elements) a unique name; a field that takes a group accepts an earlier `ref` or a group ref (see Groups). `data.refs` maps each ref to its final id, view key or group ref.
- `data.ops[]` has one entry per plan entry, in plan order: `{ index, op, ref?, name?, status: applied|skipped|rejected, reason? }`. `changed` lists new elements, new or changed views, added, changed or removed relationships (`src->dst`), styles and groups.

| op | fields |
| --- | --- |
| `addPerson` | `ref`, `name`, `description?`, `tags?`, `status?`, `owner?` |
| `addSoftwareSystem` | `ref`, `name`, `description?`, `external?`, `tags?`, `status?`, `owner?` |
| `addContainer`, `addComponent` | `ref`, `parent`, `name`, `description?`, `technology?`, `tags?`, `status?`, `owner?` |
| `addRelationship` | `source`, `destination`, `description?`, `technology?`, `interactionStyle?`, `lineStyle?`, `tags?` |
| `updateElement` | `id`, `name?`, `description?`, `technology?`, `location?` (person or system only), `tags?`, `status?`, `owner?` |
| `deleteElement` | `id` (removes its children and relationships too) |
| `updateRelationship` | `source` + `destination` (+ `match`: its current description, for parallel edges) or `id`; `description?`, `technology?`, `interactionStyle?`, `lineStyle?`, `tags?` |
| `deleteRelationship` | `source` + `destination` (+ `match`) or `id` |
| `addView` | `viewType`, `ref?`, `key?`, `scope?`, `environment?` (deployment), `title?`, `description?` |
| `updateView` | `view`, `include?` (refs or `*`), `exclude?`, `autoLayout?`, `title?`, `description?`, `renderAs?`, `sequenceOrder?` |
| `addStep` | `view`, `from`, `to`, `description?`, `response?` |
| `addDeploymentEnvironment` | `name` |
| `addDeploymentNode` | `environment`, `name`, `ref?`, `id?`, `parent?` (node), `technology?`, `instances?` |
| `addInfrastructureNode` | `node`, `name`, `ref?`, `id?`, `technology?`, `environment?` |
| `addInstance` | `node`, `of` (container or software system), `ref?`, `id?`, `environment?` |
| `addGroup` | `name`, `ref?`, `members?` (element refs), `parent?` (group) |
| `updateGroup` | `group`, `name?`, `addMembers?`, `removeMembers?` (element refs), `parent?` (group, or `""` for top level) |
| `deleteGroup` | `group` |
| `setElementStyle` | `tag`, at least one of `background`, `color`, `shape`, `border`, `stroke`, `icon`, `thickness`, `fontSize`, `opacity` |
| `setRelationshipStyle` | `tag`, at least one of `color`, `thickness`, `dashed`, `fontSize`, `opacity` |

Values: `status` is `Live`, `Planned`, `Deprecated` or `Removed`; `location` is `Internal` or `External`; `interactionStyle` is `Synchronous` or `Asynchronous`; `lineStyle` is `Curved`, `Straight` or `Orthogonal`; `viewType` is `systemLandscape`, `systemContext`, `container`, `component`, `dynamic` or `deployment`; `autoLayout` is `TB`, `BT`, `LR` or `RL`; `renderAs` is `sequence` or `diagram`. `tags` is an array of strings and is added to the existing tags, never replacing them. `thickness`, `fontSize` and `opacity` are numbers, `dashed`, `external` and `response` booleans, and `instances` a whole number or a string such as `"1..N"`. Each operation behaves like its CLI command (`addView` like `view add`, `updateView` like `view update`, `addStep` like `step add`, the deployment ops like `deploy ... add`, the group ops like `group add|update|remove`, the style ops like `style`).

## Read

- `c4hero list [--type person|softwareSystem|container|component] [--parent <ref>]`: `data.elements[]` of `{ id, type, name, parent?, group?, description?, technology?, external?, status?, owner?, tags }`. Optional fields appear only when set; `external: true` marks an external person or software system, and `group` is the ref of the element's innermost group.
- `c4hero show <ref>`: `{ id, type, name, description, technology, tags, properties, url, documents[{path,title}], status, owner, location, parent, group, children[], incoming[], outgoing[], views[] }`; `group` is the ref of the element's innermost group (`Zone/Team`) or `null`; relationships are `{ id, source, destination, description, technology }`.
- `c4hero views`: `data.views[]` of `{ key, type, title, scope, elements, relationships, autoLayout, locked, renderAs, sequenceOrder }`. `renderAs` is `diagram` or `sequence` for dynamic views and `null` otherwise; `sequenceOrder` is the lifeline order set with `view update --sequence-order`, else `null`.
- `c4hero groups`: `data.groups[]` of `{ ref, path, name, parent, scope, members[] }`. `path` is `Outer/Inner`, `parent` the enclosing group's ref or `null`, `scope` the system (container groups) or container (component groups) the group lives in, else `null`, and `members` the element ids, the members of nested groups included.
- `c4hero graph [<ref>]`: `{ nodes[{id,type,name,parent}], edges[{id,source,destination,description,technology}] }`; with `<ref>` only that element's neighbourhood.

## Elements

### add
`c4hero add person|system|softwareSystem|container|component (<name> or --name <name>) [--parent <ref>] [--id <ident>] [--description <text>] [--technology <text>] [--tags a,b] [--external] [--file <dsl>] [--dry-run] [--force]`
The name is either the single positional after the type (`add container "Shipping Service" --parent platform`) or `--name`; giving both with different values is `USAGE`. `--parent` is required for container (a system) and component (a container). Data `{ id, name }`; `changed.elements` has the id. A duplicate name is created as `Name 2` with a warning. Adds the element to views the way the app's Add Element does; warns for layout-locked views. Adding a container or component also creates a container or component view for its parent if none exists, keyed `<parentId>-container` or `<parentId>-component` (reported in `data.renamedViews`).

### update
`c4hero update <ref> [--name] [--description] [--technology] [--url] [--add-tag t]... [--remove-tag t]... [--property k=v]... [--remove-property k]... [--status Live|Planned|Deprecated|Removed] [--owner] [--location Internal|External]`
`--location` only for person and system (`USAGE` otherwise). Bad `--status` is `USAGE`.

### remove
`c4hero remove <ref>`: removes the element, its children, its relationships, view entries and sidecar entries. Data `{ removedRelationships }`.

### rename-id
`c4hero rename-id <ref> <newId>`: changes the identifier in the element, relationships, views, groups, dynamic steps, deployment instances and sidecar.

### move
`c4hero move <ref> --to <parentRef>`: a container moves to another software system, a component to another container; anything else is exit 2 `VALIDATION`.

## Relationships

### relate
`c4hero relate <src> <dst> [--description] [--technology] [--interaction-style Synchronous|Asynchronous] [--line-style Curved|Straight|Orthogonal] [--tags a,b]`
Parallel relationships between the same pair are allowed.

### update-rel
`c4hero update-rel <relRef> [--match <current description>] [--description <new>] [--technology] [--interaction-style] [--line-style] [--url] [--add-tag t]... [--remove-tag t]... [--property k=v]... [--remove-property k]`
`--match` selects among parallel edges; without it a parallel pair is `AMBIGUOUS` with candidates `rel-N (description)`.

### unrelate
`c4hero unrelate <relRef> [--match <description>]`

## Groups

```
c4hero group add <name> [--members <ref,ref,...>] [--parent <group>]
c4hero group update <group> [--name <name>] [--add-member <ref>]... [--remove-member <ref>]... [--parent <group>|'']
c4hero group remove <group>
```
Groups have no identifier in the DSL; they are addressed by group ref: the path of names from the outermost group (`Zone/Team`), or the name alone when it is unique. When groups at different levels share a path, the plain path means the top-level one and `<systemOrContainerId>:<path>` the one inside that system or container. `groups`, `list` and `show` print the shortest ref that works. An ambiguous name fails `AMBIGUOUS` with the candidates' refs.

Membership follows Structurizr: an element is in one chain of nested groups, and a group holds every member of the groups nested in it. Adding an element to a group also adds it to the enclosing groups and takes it out of any unrelated group (`warnings` names the group it left). Removing it from a group also removes it from that group's nested groups; it stays in the enclosing groups. `--parent` nests a group (its members join the new parent chain); `--parent ''` makes it top level. `group remove` keeps the elements, lifts nested groups to the removed group's parent and leaves the members in that parent.

A group holds people and software systems, containers of one system, or components of one container, and nested groups follow their parent; mixing levels is exit 2 `VALIDATION`, as are a name containing `/`, a name already used by a group with the same parent at the same level, nesting a group in itself or its own nested group, and any change the DSL could not write back with the same members. Data: `{ ref, path, name, parent, scope, members }` (`{ removed }` for `remove`); `changed.groups` lists the ref. Group styling is not covered.

## Documents

### link-doc
`c4hero link-doc <ref|relRef> --path <repo-relative.md|.html> [--title <text>] [--create] [--match <description>]`
Path rules: relative to the project root, ending in `.md`, `.markdown`, `.html` or `.htm`, no `..`, absolute or hidden segments (`USAGE` otherwise). Relinking the same path updates the entry (`data.updatedExisting`) and keeps its title unless `--title` is given. A missing file warns. `--create` writes a markdown stub (H1 name, description, technology, relationships list), never overwrites, and is `USAGE` for an HTML path; `data.created` tells if it did. Result `data`: `{ target, documents[], updatedExisting, created }`.

### unlink-doc
`c4hero unlink-doc <ref|relRef> --path <repo-relative.md|.html> [--match <description>]`

## Views and styles

### view
```
c4hero view add --type landscape|context|container|component|dynamic|deployment [--scope <ref>] [--key <key>] [--title <t>] [--description <d>] [--environment <env>]
c4hero view update <key> [--include <ref|*>]... [--exclude <ref>]... [--auto-layout TB|BT|LR|RL] [--title <t>] [--description <d>] [--render-as sequence|diagram] [--sequence-order <ref,ref,...>]
c4hero view remove <key>
```
`--scope` is the system (context, container, dynamic) or container (component). `--environment` is for deployment views. `changed.views` lists the key. Without `--key` it is `<scopeId>-<type>` (`landscape` without a scope), made unique with `-2`, `-3`; a `--key` you give is kept as is.

`--render-as sequence` draws a dynamic view as a sequence diagram (one lifeline per participant, one message per step); `--render-as diagram` goes back. `--sequence-order a,b,c` sets the left-to-right lifeline order: element refs that take part in the view's steps, each once; unlisted participants follow in first-appearance order, and `--sequence-order ''` resets it. Both are dynamic-only (`USAGE` otherwise), are stored in the sidecar, and are what `export` renders. A layout-locked view keeps its lifeline order and warns.

Views that other commands create automatically (`add container`/`component`, `move`, and the adds in `apply`) get the same readable default instead of a random key. `changed.views` shows the final keys and `data.renamedViews` maps the store's temporary key to the final one (`{}` is omitted when nothing was renamed).

### style
```
c4hero style element --tag <tag> [--background <c>] [--color <c>] [--shape <s>] [--border <b>] [--stroke <c>] [--thickness <n>] [--font-size <n>] [--opacity <n>] [--icon <url>]
c4hero style relationship --tag <tag> [--color <c>] [--thickness <n>] [--dashed true|false] [--font-size <n>] [--opacity <n>]
```

### step
```
c4hero step add --view <key> --from <ref> --to <ref> [--description <text>] [--response]
c4hero step move --view <key> --index N --to M
c4hero step remove --view <key> --index N
```
Dynamic views only; indexes are 1-based. A step reuses a relationship from `--from` to `--to`, or creates one when none exists (it then gets `--description` as its label; without `--description` it has no label and `check` flags it). `--response` marks a return step: it is a `USAGE` error if a forward relationship `--from` to `--to` already exists, so give it the reverse of an existing forward relationship.

## Deployment

```
c4hero deploy env add <name>
c4hero deploy node add --env <name> --name <text> [--parent <node>] [--technology <text>] [--instances <n>] [--id <ident>]
c4hero deploy instance add --node <ref> --of <containerOrSystemRef> [--env <name>]
c4hero deploy infra add --node <ref> --name <text> [--technology <text>] [--env <name>]
c4hero deploy remove <ref> [--env <name>]
```
`deploy remove` takes a node, instance or infrastructure id and removes it with everything under it. Removing an environment is not supported.

## Export

`c4hero export --view <key> --format png|svg [--theme light|dark] [--out <path> | --out-dir <dir> | --temp] [--padding <fraction, default 0.05>]`
`c4hero export --views <a,b,c> | --all --format png|svg [--theme light|dark] [--out-dir <dir> | --temp] [--padding <fraction>]`
Renders views in a headless local Chromium-based browser (the OS default if Chromium-family, else the first installed one; `C4HERO_BROWSER` overrides). Does not modify the workspace and has no `--dry-run`. Give exactly one of `--view`, `--views` (comma-separated, repeatable, duplicates dropped, order kept) or `--all` (every key `c4hero views` lists). Unknown view: `NOT_FOUND` listing view keys, before anything is launched. No browser: exit 4.

One view: data `{ view, format, out, bytes, browser: { name, source } }`; default `out` is `<viewKey>.<format>` next to the `.dsl` file, or in `--out-dir`. `--out` must end in `.png` or `.svg` matching `--format`, stay inside the project root and contain no hidden (`.`-prefixed) or `..` segments (`USAGE` otherwise).

Several views: one browser launch and one page render every view, each to `<out-dir>/<viewKey>.<format>` (`--out-dir` defaults to the `.dsl` file's directory, is created if missing, and has the same root and hidden-segment rules; `--out` is `USAGE` here). Data `{ format, outDir, exported: [{ view, out, bytes }], failed: [{ view, reason }], browser }`. A view that fails (for example one with no elements) is listed in `failed` and the others still render. If any view failed the result is `ok: false` with `error.code: VALIDATION` (exit 2), `error.candidates` as `<view>: <reason>`, and `data` still listing the files written. The time budget is 60s per view.

`--temp` (one view or several) writes to a new `c4hero-export-*` directory under the OS temp directory instead, so nothing lands in the repository; `out` and `outDir` give its path. The directory is created after every check passes and removed again if no view was written. It cannot be combined with `--out` or `--out-dir` (`USAGE`).

### overview
`c4hero overview [--dir <dir, default docs/architecture>] [--format png|svg, default png] [--theme light|dark]`
Writes `<dir>/README.md` and `<dir>/images/<viewKey>.<format>`: one `## <view title>` section per view (in `views` order) with its image and a table of the view's elements (Element, Type, Technology, Description, Owner, Status, Documents; documents link relative to the page, the page itself is left out). Does not modify the workspace. `--dir` is relative to the working directory (the default to the project root), must stay inside the project root and contain no hidden segment.

The generated block sits between `<!-- c4hero:overview fingerprint=<sha256> -->` and `<!-- /c4hero:overview -->`; text outside it is kept, a new file gets an H1 above it, and an existing file without the block gets it appended (with a warning). The fingerprint covers the CLI version, the export viewer build, `--format`, `--theme`, the `.dsl` with its `!include`s inlined, and the sidecar. Views are exported (one browser session, as `export --views`) only when the fingerprint changed or their image is missing, so a rerun on an unchanged model writes nothing: exports are not byte-stable and are not repeated. Link the page (`link-doc`) before running `overview`, since the link changes the sidecar and the diagrams show a document indicator. A view that fails to render gets a "could not be rendered" line instead of an image and a warning; images of removed or failed views that the page referenced are deleted. A warning names the `link-doc` call when no element links the page. No browser or viewer: exit 4 and no page is written.

Data: `{ page, pagePath, written, fingerprint, reused, views: [{ key, title, image, rendered: exported|reused|failed, reason? }], removedImages[], browser }`. `image` and `removedImages` are project-root-relative; `browser` is `null` when nothing was exported.

## Utility

- `c4hero version`: prints the CLI version.
- `c4hero help [<command>]`: lists commands or prints usage for one. `c4hero <command> --help` is equivalent.
