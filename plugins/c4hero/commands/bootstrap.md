---
description: Create a first c4hero model for a repository that has none, by running the model-from-codebase workflow in create mode.
argument-hint: "[product-name] [path/to/workspace.dsl]"
allowed-tools: Bash(node *c4hero.mjs*), Read, Glob, Grep, Write
---

Create the first C4 model of this repository. Use the `model-from-codebase` skill in create mode: discover the system from the code, propose people, software systems, containers and relationships with the file each one comes from, and write only after the user confirms.

The CLI is `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; below it is written `c4hero`. Start every Bash call with `node` and the full bundle path, one CLI command per call: a shell variable or a `;` chain does not match this command's allowed tools and is denied.

Arguments: `$ARGUMENTS`. A word or phrase is the proposed product name; a path ending in `.dsl` is the proposed workspace location. Both are still confirmed in step 2.

Rules:
- NEVER write a file in the repository before the user has confirmed the product name, the location and the proposed model.
- Model the system context and containers only. Components and deployment are out of scope here; step 7 offers the follow-ups.
- Write only through `c4hero init`, `c4hero apply --plan`, `c4hero view update`, `c4hero link-doc` and `c4hero check`. No hand-written DSL.

## 1. Make sure there is no model yet

Run `c4hero list`.

| Result | Then |
| --- | --- |
| `ok: true` | A workspace exists. Say which file it is and stop: `/c4hero:sync-from-code` updates it. |
| Error `MULTIPLE_WORKSPACES` | Several `.dsl` files exist. List them and stop: pin one in `.c4hero/config.json` or pass `--file`, then use `/c4hero:sync-from-code`. |
| Error `NOT_FOUND` with "Workspace file not found" | `.c4hero/config.json` pins a file that does not exist yet. Continue, and propose that path as the location. |
| Error `NOT_FOUND` with "No .dsl file found" | Continue. |

## 2. Confirm the product name and the location

Propose a product name from the README title, the root `package.json` `name` (or `go.mod` module, `pyproject.toml` project) or the repository folder, and say where it came from. Propose the location `workspace.dsl` at the repository root, unless the arguments or `.c4hero/config.json` give another, or the repository keeps architecture files in a folder such as `docs/architecture/`. Every later command finds the file on its own as long as it is the only `.dsl` in the repository.

Ask the user to confirm or change both, and wait for the answer. Nothing is written yet.

## 3. Discover

Follow `model-from-codebase` Step 1 (discover) and Step 2 (map to C4). Skip its Step 3 (deployment), but note whether infrastructure files exist (`docker-compose*.yml`, `k8s/`, `helm/`, `*.tf`, `serverless.yml`) for step 7.

For a large repository (many services or deployables), suggest delegating discovery and the proposal to the `architecture-modeler` agent so the file reads stay out of this conversation; it returns the proposal for the user to confirm.

## 4. Propose and stop

Present, as `model-from-codebase` Step 4 describes:

1. People, the software system, external systems and containers: id (camelCase), type, name, technology, description, source file.
2. Relationships: source -> destination, label (verb phrase), technology, source file. Include the system-level relationships the skill's Step 2 asks for (each person -> the system, the system -> each external system); without them the system context view has no arrows.
3. Views: a system context view of the system, and its container view (created automatically with the first container, keyed `<systemId>-container`), which will also show the people and external systems around the containers.
4. Existing markdown to link (`README*`, `docs/`, ADRs, per-service READMEs), with the element or relationship each file describes.
5. Guesses marked "unverified", and anything skipped.

Ask the user to approve, change or drop items. Then STOP. Proceed only on an explicit yes.

## 5. Write

1. `c4hero init --template blank --name "<Product>" --file <location>`. It refuses to overwrite an existing file; never add `--overwrite` without the user's answer.
2. Write the plan JSON to a file outside the repository (a temporary directory or the scratchpad), in the format `model-from-codebase` Step 5 shows: people and systems, then containers with `parent`, then relationships, then `{ "op": "addView", "viewType": "systemContext", "scope": "<system ref>", "title": "<System> - System Context" }`.
3. `c4hero apply --plan <file> --dry-run --file <location>` and summarise the diff.
4. `c4hero apply --plan <file> --file <location>`. Read `data.ops`: report any `skipped` or `rejected` entry with its reason and fix it with a follow-up plan. `data.refs` maps each plan `ref` to the real id; use those ids from here on.
5. `c4hero view update <systemId>-container --include '*' --file <location>`: the auto-created container view holds only the containers, and `*` adds the people and external systems related to them.
6. `c4hero views --file <location>`: there must be a `systemContext` view with relationships, and a `container` view for the system with its people and external systems. If the container view is missing, add it with a one-op plan (`"viewType": "container"`, the same `scope`) and include `*` as above.

## 6. Link docs and check

1. For each confirmed doc: `c4hero link-doc <id|src->dst> --path <repo-relative.md> --title "<title>" --file <location>`.
2. `c4hero check --file <location>`. Fix errors through the CLI and run it again until it reports no errors; report warnings (missing descriptions, orphans) to the user.

## 7. Report

Finish with the workspace path, the element ids written by type, the view keys, the linked docs and the `check` result. Then name the next steps that apply:

- Infrastructure files were found: `/c4hero:sync-from-code` adds deployment environments and views from them.
- `/c4hero:review-model` checks the new model against the C4 rules; `/c4hero:export <view-key>` renders a view to PNG or SVG.
