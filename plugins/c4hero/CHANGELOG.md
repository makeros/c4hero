# Changelog

All notable changes to the c4hero Claude Code plugin are documented in this file.
Changes to the c4hero app are in the [repository changelog](../../CHANGELOG.md).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this plugin adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The version is the one in `.claude-plugin/plugin.json`; Claude Code updates an
installed copy when it changes.

## [0.13.0] - 2026-11-27

### Added

- `/c4hero:docs [dir]` writes `docs/architecture/README.md` (or the given
  directory) with one section per view: the exported diagram and a table of
  the view's elements with technology, description, owner, status and links
  to their documents. It links the page to the main software system with
  `link-doc` and runs `check`. Running it again updates the page in place,
  keeps text outside the generated block, and re-exports diagrams only when
  the model changed, so an unchanged model leaves no diff.
- `c4hero overview [--dir] [--format] [--theme]` generates that page. It works
  on workspaces split with `!include`.

## [0.12.0] - 2026-11-27

### Added

- `/c4hero:drift` checks what the current branch changed against the model
  without scanning the whole repository. It reads `git diff <base>...HEAD`
  (default `origin/main`), skips documentation, tests and lockfiles, and looks
  for new deployables, data-store, queue and external API clients, removed
  services and changed protocols. It reports each drift item with the
  `path:line` that shows it, or "No drift", writes a plan that
  `c4hero apply --dry-run` accepts, and applies it only on approval, with
  removals confirmed separately.

## [0.11.0] - 2026-11-27

### Added

- `c4hero group add|update|remove` creates, renames, nests and removes groups
  and changes their members, and `c4hero groups` lists them. Plans take
  `addGroup`, `updateGroup` and `deleteGroup`. Groups are addressed by name or
  by their `Outer/Inner` path. Adding an element to a group moves it out of any
  unrelated group, and a group holds one level of elements.
- `c4hero list` and `c4hero show` report the group an element belongs to.

## [0.10.0] - 2026-11-27

### Added

- `check`, `list`, `show`, `views`, `graph` and `export` resolve local
  `!include <file|directory>` relative to the including file, so a workspace
  split across files reads and validates as one. An error in an included file
  names that file and its own line. Remote (URL) includes are not resolved.
- `check --file` on an included file checks the workspace that includes it,
  and discovery without `--file` picks the root file instead of failing with
  `MULTIPLE_WORKSPACES`.

### Changed

- The post-edit and Stop hooks validate workspaces that use `!include` instead
  of skipping them.
- Mutating commands refuse workspaces that use `!include` with `LOSSY_FILE`
  even with `--force`, because the CLI never writes into included files.

## [0.9.0] - 2026-11-27

### Added

- `/c4hero:review-model` opens with the model health from `c4hero check`
  (filled names, descriptions, technologies and relationship labels) and ends
  with the health before and after its changes.
- After the findings, `/c4hero:review-model` asks one question at a time, with
  suggested answers, for missing element descriptions, owners and statuses.
  Description drafts come from the model and code, owners from the model or
  `CODEOWNERS`. Owner and status are asked once per software system. Answers
  are applied in one `apply` plan; a skipped question writes nothing.
- `c4hero list` includes `status`, `owner` and `external` when they are set.

## [0.8.0] - 2026-11-27

### Added

- `/c4hero:review-model` exports the in-scope views to PNG in one call and
  reads the images for crowded views, crossing or overlapping edges, truncated
  or colliding labels, empty views and dynamic views that read better as a
  sequence. Each visual finding cites its image and proposes a CLI fix; nothing
  changes until you approve. Without a usable Chromium-based browser the visual
  pass is skipped and the rest of the review still runs.
- `c4hero export --temp` (with `--view`, `--views` or `--all`) writes to a fresh
  directory under the OS temp directory instead of the repository.

## [0.7.1] - 2026-11-27

### Added

- The plugin README has a "See your diagrams" section: open the `.dsl` file's
  folder at app.c4hero.com with **Open collection**, or run
  `npm run dev -- --workspace <folder>` in a clone.
- The `c4hero-modeling` skill tells the user how to open the diagram after it
  creates or changes a view.

## [0.7.0] - 2026-11-27

### Added

- `/c4hero:bootstrap` creates a first model for a repository with no `.dsl`
  workspace: it confirms the product name and file location, proposes people,
  software systems, containers and relationships with the file each comes
  from, and after approval writes them, links existing markdown docs and
  leaves a system context view and a container view.

### Changed

- `/c4hero:sync-from-code` and `/c4hero:trace` point repositories without a
  workspace to `/c4hero:bootstrap`.
- `model-from-codebase` also proposes system-level relationships (person to
  system, system to external system), so the system context view draws arrows,
  and widens the auto-created container view to the people and external
  systems around the containers.

## [0.6.0] - 2026-11-27

### Added

- `c4hero export --all` or `--views a,b,c` with `--out-dir <dir>` writes
  `<dir>/<viewKey>.<format>` for each view from one browser launch. A failing
  view does not stop the others; the call then exits 2 and still reports the
  written files.
- `/c4hero:export` accepts `all` or several view keys.

## [0.5.0] - 2026-11-27

### Added

- `model-from-codebase` and `/c4hero:sync-from-code` turn docker-compose,
  Kustomize overlays, Helm values files, Terraform workspaces and serverless
  stages into one deployment environment each, with deployment nodes,
  container instances and infrastructure nodes, and one deployment view per
  environment. Each proposal names the file it came from.
- In update mode, deployment nodes that no longer appear are asked about and
  removed with `c4hero deploy remove`.

## [0.4.0] - 2026-11-27

### Added

- `/c4hero:trace <scenario>` follows a scenario such as checkout from its entry
  point through the code across containers, data stores, queues and external
  APIs, proposes ordered steps that each cite `path:line`, and after approval
  writes one dynamic view drawn as a sequence diagram.

## [0.3.0] - 2026-11-27

### Added

- A Stop hook runs `c4hero check --fast` on every `.dsl` file git reports as
  modified, added, renamed or untracked before Claude finishes, and returns
  errors to Claude so it fixes them. This catches edits made through Bash. It
  blocks at most once per turn, skips workspaces that use `!include`, and never
  blocks on a git or CLI failure.
- A hook denies Edit, Write and MultiEdit on `.c4hero.json` sidecars and points
  Claude to `view update` and `apply --plan`.

## [0.2.0] - 2026-11-25

### Changed

- The `architecture-modeler` agent preloads the `model-from-codebase` and
  `structurizr-dsl` skills it is told to use.
- The skills describe the post-edit hook as it runs, HTML document links, and
  the view types `apply` accepts.

### Fixed

- `c4hero apply --plan` rejects an operation that carries a field it does not
  take, such as `technology` on `addPerson`, and names the field. Before, the
  field was dropped without a warning. Every rejected operation gives its
  reason.
- `c4hero export` with a missing export viewer fails with `EXPORT_ENV` and says
  how to fix it, in place of an `INTERNAL` error.

## [0.1.0] - 2026-10-13

### Added

- First release: a bundled `c4hero` CLI (Node.js 22 or newer, no dependencies)
  that creates, edits, queries, validates, document-links and exports a
  Structurizr DSL workspace, writing the same DSL as the app.
- PNG and SVG export through the user's installed Chromium-family browser.
- Skills `c4hero-modeling`, `structurizr-dsl` and `model-from-codebase`; the
  commands `/c4hero:export`, `/c4hero:link-docs`, `/c4hero:review-model` and
  `/c4hero:sync-from-code`; the `architecture-modeler` agent; and a hook that
  checks every `.dsl` edit made with Edit, Write or MultiEdit.
