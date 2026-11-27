# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Claude Code plugin 0.13.0: `/c4hero:docs` writes an architecture
  overview page.** It writes `docs/architecture/README.md` (or the directory
  you give) with one section per view: the exported diagram and a table of
  the view's elements with technology, description, owner, status and links
  to their documents. The page is linked to the main software system with
  `link-doc`. Running it again updates the page in place, keeps text outside
  the generated block, and re-exports diagrams only when the model changed,
  so an unchanged model leaves no diff. The new `c4hero overview` CLI command
  does the work.

- **Claude Code plugin 0.12.0: `/c4hero:drift`.** Checks what the current
  branch changed against the model, without scanning the whole repository.
  It reads `git diff <base>...HEAD` (default `origin/main`), skips
  documentation, tests and lockfiles, and reads the changed code, manifests,
  config and infrastructure files for new deployables, data-store, queue and
  external API clients, removed services and changed protocols. It reports
  each drift item with the `path:line` that shows it, or "No drift", writes a
  plan that `c4hero apply --dry-run` accepts, and applies it only on
  approval, with removals confirmed separately.

- **Claude Code plugin 0.11.0: groups in the CLI and in `apply` plans.**
  `c4hero group add|update|remove` creates, renames, nests and removes
  groups and changes their members, and `c4hero groups` lists them. Plans
  take `addGroup`, `updateGroup` and `deleteGroup`. Groups are addressed by
  name or by their `Outer/Inner` path, since the DSL gives them no
  identifier. Membership follows Structurizr: adding an element to a group
  moves it out of any unrelated group, and a group holds one level of
  elements. `list` and `show` report the group an element belongs to.

- **Claude Code plugin 0.10.0: workspaces split with `!include`.** `check`,
  `list`, `show`, `views`, `graph` and `export` resolve local
  `!include <file|directory>` relative to the including file (a directory
  brings in every `.dsl` file below it, in path order), so a workspace split
  across files reads and validates as one. An error in an included file
  names that file and its own line. `check --file` on an included file
  checks the workspace that includes it, and discovery without `--file`
  picks the root file instead of failing with `MULTIPLE_WORKSPACES`. The
  post-edit and Stop hooks now validate these workspaces instead of
  skipping them. Mutating commands still refuse them with `LOSSY_FILE`, now
  even with `--force`, because the CLI never writes into included files.
  Remote (URL) includes are not resolved.
- **Claude Code plugin 0.9.0: `/c4hero:review-model` scores the model and
  asks what it cannot know.** The review opens with the model health from
  `c4hero check` (filled names, descriptions, technologies and relationship
  labels). After the findings it asks you, one question at a time with
  suggested answers, for missing element descriptions, owners and statuses:
  description drafts built from the model and code, owners already in the
  model or in `CODEOWNERS`, and the status values. Owner and status are asked
  once per software system. Your answers are applied in one `apply` plan,
  nothing is written for a skipped question, and the review ends with the
  health before and after. `c4hero list` now includes `status`, `owner` and
  `external` when they are set.
- **Claude Code plugin 0.8.0: `/c4hero:review-model` looks at the rendered
  views.** After the rule review it exports the in-scope views to PNG in one
  call and reads the images for crowded views, crossing or overlapping edges,
  truncated or colliding labels, empty views and dynamic views that read
  better as a sequence. Each visual finding cites its image and proposes a
  CLI fix (split the view, change the auto-layout direction, shorten a label,
  render as a sequence); nothing changes until you approve. Without a usable
  Chromium-based browser the visual pass is skipped and the rest of the
  review still runs. The images come from the new `c4hero export --temp`
  (with `--view`, `--views` or `--all`), which writes to a fresh directory
  under the OS temp directory instead of the repository.
- **Claude Code plugin 0.7.1: how to see your diagrams.** The plugin README
  has a "See your diagrams" section: open the `.dsl` file's folder at
  app.c4hero.com with **Open collection** in a Chromium-family browser, where
  the app reloads Claude's changes within a second, or run
  `npm run dev -- --workspace <folder>` in a clone. The `c4hero-modeling`
  skill now tells the user how to open the diagram after it creates or
  changes a view.
- **Claude Code plugin 0.7.0: `/c4hero:bootstrap`.** A starting point for
  a repository with no `.dsl` workspace. It confirms the product name and
  where the workspace file goes, proposes people, software systems,
  containers and relationships with the file each one comes from, and after
  approval writes them with `init` and `apply`, links existing markdown docs
  and ends with a clean `check`, leaving a system context view and a
  container view. `/c4hero:sync-from-code` and `/c4hero:trace` now point
  repositories without a workspace to it. Components and deployment are left
  to the other commands. `model-from-codebase` now also proposes system-level
  relationships (person to system, system to external system), so the
  system context view draws arrows, and widens the auto-created container
  view to the people and external systems around the containers.
- **Claude Code plugin 0.6.0: export several views in one call.**
  `c4hero export --all` or `--views a,b,c` with `--out-dir <dir>` writes
  `<dir>/<viewKey>.<format>` for each view from one browser launch instead
  of one per view, and `/c4hero:export` accepts `all` or several keys.
  `data` lists every file written and every view that failed with its
  reason; a failing view does not stop the others, and the call then exits
  2 with the written files still reported. `--view` is unchanged.
- **Claude Code plugin 0.5.0: deployment views from infrastructure files.**
  `model-from-codebase` and `/c4hero:sync-from-code` now turn
  docker-compose, Kustomize overlays, Helm values files, Terraform
  workspaces and serverless stages into one deployment environment each,
  with deployment nodes, container instances (replica counts and HPA ranges
  as `instances`) and infrastructure nodes such as ingresses, and propose
  them with the file each one came from. After approval they are written in
  the same plan as the containers, with one deployment view per
  environment. In update mode, nodes that no longer appear are asked about
  and removed with `c4hero deploy remove`. Cost and sizing data and live
  cloud state are not read.
- **Claude Code plugin 0.4.0: `/c4hero:trace <scenario>`.** Follows a
  scenario such as checkout from its entry point through the code across
  containers, data stores, queues and external APIs, and proposes ordered
  steps that each cite `path:line`. After approval it writes one dynamic view
  drawn as a sequence diagram, with lifelines in call order, and exports it
  when asked. Component-level traces and parallel step groups are not
  covered.
- **Claude Code plugin 0.3.0: `.dsl` changes made through Bash are checked.**
  A new Stop hook runs `c4hero check --fast` on every `.dsl` file git reports
  as modified, added, renamed or untracked before Claude finishes, and returns
  parse and integrity errors to it so it fixes them. Before, only Edit, Write
  and MultiEdit were checked, so edits made with sed, heredocs or scripts went
  unvalidated. The hook blocks at most once per turn, skips workspaces that
  use `!include`, and never blocks on a git or CLI failure. The release also
  ships the hook that denies Edit, Write and MultiEdit on `.c4hero.json`
  sidecars and points Claude to `view update` and `apply --plan`.
- **Adjustable orthogonal routes.** Selecting an orthogonal relationship shows
  a grip on its middle segment; drag it (or use the arrow keys) to slide the
  segment toward the source or the target, and double-click it or use
  **Reset route** in the inspector to go back to the default. Routes are saved
  per view in the `.c4hero.json` sidecar as a fraction of the distance between
  the nodes, so they follow the nodes when they move. Auto-arrange clears them,
  and they can't be edited in a locked view, in view mode or in the read-only
  viewer.
- **Sequence diagrams.** A "Sequence" toggle in the canvas top pill (also in
  the mobile "More actions" menu and the command palette as "Show as sequence
  diagram" / "Show as diagram") redraws a dynamic view as a sequence diagram:
  one lifeline per participant in first-appearance order and one horizontal
  message per step, top to bottom, numbered like the steps sidebar. Response
  steps are dashed with an open arrowhead, as are asynchronous relationships.
  Clicking a message selects that step; dragging a participant header sideways
  reorders the lifelines (undoable; not in a locked view or the read-only
  viewer). The choice and lifeline order are saved per view in the
  `.c4hero.json` sidecar, not the DSL, so the locked viewer and `c4hero export`
  render the view the same way. Auto-arrange is disabled in sequence view, and
  parallel steps are not grouped into frames yet.

- **View mode.** An eye icon on the left tool rail switches the canvas to
  pan, zoom and click-to-select only: nodes, groups and deployment boundaries
  can't be dragged, and relationships can't be drawn or reconnected; a drag
  that starts on a node pans the canvas. Off by default in the editor, on by
  default in the read-only viewer, and always toggleable.

- **Agent terminal (dev server only).** `npm run dev -- --workspace <dir>
  --terminal` embeds a persistent shell in a left-docked panel, toggled from
  the command palette, so Claude Code or the `c4hero` CLI can run beside the
  canvas. The current selection can be sent to the prompt. Guarded by
  loopback, `Host`, `Origin` and per-start token checks; refused on Windows
  and with tunnel or LAN dev settings; absent from production builds.

- **C4 cheat sheet.** A new `/cheat-sheet` page, opened in a new tab from a
  `BookOpenText` icon in the canvas top pill (also shown in read-only mode and
  as a menu row on mobile), covers every C4/Structurizr element kind and view
  type: definitions, use-for / not-for guidance, real-world examples, an
  element × view matrix, and a "What is it?" decision guide mapping everyday
  things to the element type they should be modeled as.
- **Copyable identifiers in the inspector.** Elements, deployment elements and
  relationships show their DSL reference under the name (`serverA`,
  `labUser->experimentDesign`); clicking copies it, in the form the c4hero CLI
  accepts, so it can be pasted into a conversation with an agent. Parallel
  relationships copy `'src->dst' --match "<description>"`. The plugin's
  modeling skill tells agents to use pasted references as-is.

- **Sequence diagrams from the CLI.** `c4hero view update <key> --render-as
  sequence` draws a dynamic view as a sequence diagram, and `--sequence-order
  a,b,c` sets its lifeline order, so agents can produce (and `c4hero export`
  can render) sequence diagrams without touching the sidecar. `c4hero views`
  reports each view's `renderAs` and `sequenceOrder`.
- **`c4hero apply` plans cover the whole model.** New plan operations:
  `updateRelationship` and `deleteRelationship` addressed by source and
  destination (plus `match` for parallel edges) instead of unstable `rel-N`
  ids; `addView` for all six view types with a `ref` later operations can use;
  `updateView` (contents, layout, title, sequence rendering); `addStep`;
  `addDeploymentEnvironment`, `addDeploymentNode`, `addInfrastructureNode`
  and `addInstance`; `setElementStyle` and `setRelationshipStyle`. Element adds
  take `tags`, `status` and `owner`, and `addRelationship` takes
  `interactionStyle`, `lineStyle` and `tags`. Each operation behaves like its
  CLI command. A plan is validated up front, an operation that fails is rolled
  back and skipped with its reason while the rest applies, and `data.ops`
  reports every entry in plan order.

### Fixed

- A workspace with nested groups can be edited again by the CLI. The
  `structurizr.groupSeparator` properties block the serializer writes for
  nested groups was reported as unmodelled, so every later CLI write failed
  with `LOSSY_FILE` and `check` listed it as lossy.
- **Claude Code plugin 0.2.0.** The version is bumped so installed copies pick
  up the plugin changes made since 0.1.0. `c4hero apply --plan` now rejects an
  operation that carries a field it does not take, such as `technology` on
  `addPerson`, and names the field. Before, the field was dropped without a
  warning. Every rejected operation now gives its reason in place of "invalid
  operation". `c4hero export` with a missing export
  viewer now fails with `EXPORT_ENV` and says how to fix it, in place of an
  `INTERNAL` error. The `architecture-modeler` agent now preloads the
  `model-from-codebase` and `structurizr-dsl` skills it is told to use. The
  skill references now describe the post-edit hook, HTML document links and
  the view types `apply` accepts correctly.

### Security

- **`npm audit` reports no advisories.** DOMPurify, which sanitises rendered
  markdown documents in the app and the plugin's export viewer, moves to
  3.5.0. The development and build toolchain moves to vite 8.4, vitest
  4.1.12 and typescript-eslint 8.74, and undici, zod, fast-uri, glob and
  serialize-javascript move to their patched releases. The expired
  brace-expansion exception is removed from the audit allowlist.

## [0.4.0] - 2026-08-30

### Added

- **Dynamic and deployment views — c4hero now covers the complete C4 view
  set.** Workspaces using `dynamic` views (ordered interaction steps,
  including response messages and repeated steps) and `deployment` views
  (`deploymentEnvironment`, nested `deploymentNode`s, `containerInstance` /
  `softwareSystemInstance`, `infrastructureNode`) parse, render, and
  re-serialize losslessly, verified against the real Structurizr parser in
  CI. Dynamic views number every interaction step on its edge; deployment
  views draw the environment as nested deployment-node boundaries around the
  instances and infrastructure running inside them. Rendering, layout, drag,
  and export are fully wired, and topology can be authored visually (see
  below).
- **Lock a whole view's layout.** One switch in the Auto-arrange menu freezes
  the active view: Auto-arrange and layout-direction changes become no-ops and
  nothing can be dragged — not even by accident. Element locks keep working
  independently underneath, so unlocking the view brings back exactly the
  mixed state you had. The lock shows as a badge on the Auto-arrange button,
  is undoable, and survives reload via the sidecar.
- **Lock a node in place.** Auto-arrange used to be all or nothing: hand-place
  two elements and re-running it threw that work away. Locked nodes now hold
  their exact position through Auto-arrange and layout-direction changes while
  everything else reflows around them, and they can't be dragged by accident.
  Lock from the element panel or the multi-select bar; locked nodes carry a
  small lock marker, and **Unlock all** sits in the Auto-arrange menu. Lock
  state is saved alongside positions and survives a reload. Requested in
  [#108](https://github.com/c4hero/c4hero/issues/108).

- **Author deployment topology visually.** The add panel on a deployment view
  edits the environment's topology: add deployment nodes (top-level or
  nested), infrastructure nodes, and container / software-system instances;
  rename nodes inline; delete anything with its subtree cascading through
  relationships and view membership. Scoped views pick up only instances of
  their system, positions survive topology edits, everything is undoable, and
  the result serializes to DSL the real Structurizr parser accepts.
- **Scoped deployment views say what they hide.** A deployment view scoped to
  a software system only draws subtrees deploying that system — which used to
  make topology edits look like silent no-ops. The topology editor now shows a
  "scoped to …" chip, badges elements the scope filters out, annotates
  out-of-scope options in the instance picker, warns before an add that won't
  appear, and offers a one-click jump to (or creation of) the unscoped view of
  the same environment.
- **What's new in c4hero, in c4hero.** A subtle release-notes pill appears for
  returning users when a build ships announced features; clicking it opens the
  highlights with a link to the full changelog, and dismissing it keeps it
  gone until the next announcement. Off by default for self-hosted and fork
  builds — enable with `VITE_WHATS_NEW=1`.
- **Edit dynamic view steps visually.** The add panel on a dynamic view is now
  a step editor: add interactions between in-scope elements (picking the
  reverse of an existing relationship authors a response step; a brand-new
  pair creates the model relationship too), reorder with the sequence
  renumbering automatically, override per-step descriptions inline, and
  delete steps — membership follows the steps, edits are undoable, and the
  result serializes losslessly.

### Fixed

- **Parallel interaction sequences now number exactly like Structurizr.**
  Brace groups in a dynamic view used to be flattened into one running
  sequence (1, 2, 3, 4); the real parser clones the counter at `{` and
  reverts it at `}`, so branches share a base number and the step after the
  groups reuses it too. c4hero now matches that numbering — verified against
  the Structurizr CLI — and re-serializes the brace groups so the orders
  survive a round-trip instead of silently renumbering.
- **Clicking a numbered step in a dynamic view now highlights it.** Step
  edges carry step-scoped ids, and selection synced by edge id, so the
  emphasis never applied; it now matches on the backing relationship, which
  also highlights every step of that relationship at once.
- The Add Element panel on dynamic and deployment views now explains that
  steps and topology are authored in the DSL, instead of opening as an empty
  dead end.
- **Crowded nodes no longer stack their connections.** Each side of a node now
  offers seven connection points instead of three, so a system with several
  integrations fans them out along its edge rather than routing the fourth
  relationship onto the same pixels as the first. Diagrams with one, two or
  three connections on a side are unchanged. Reported in
  [#108](https://github.com/c4hero/c4hero/issues/108).
- Corrected the documented AI feature set. The 0.3.0 notes and the README both
  described a **From your code** repo scan that proposes elements from a local
  repository. That feature was never shipped — no implementation exists — so the
  claim has been removed from both. It remains a candidate for a future release
  rather than something you can use today.

## [0.3.0] - 2026-07-07

Adds an optional, bring-your-own-key AI assistant. It stays inert until you enter
your own provider key; the key never leaves your browser and requests go directly
to the provider you choose — c4hero never sees your key or your model data.

### Highlights

- **AI assistant (BYOK)** — opt-in, runs entirely against your own key for
  **Anthropic**, **OpenAI**, or **Google Gemini**. Keys are stored only in this
  browser and sent only to the chosen provider. See [PRIVACY.md](PRIVACY.md).

### Added

- **Model health** — an instant, deterministic readout of how complete your model
  is (descriptions, technologies, untyped relationships), with click-to-fix gaps
  and a 100% celebration.
- **Improve my model** — one guided flow that fixes the instant missing-info gaps,
  runs an AI **deep review** (orphans, untyped links, naming/boundary issues), and
  folds in an **interview** that asks about anything it can't infer. The scope lives
  in the Improve button (a split caret), grounding the review/questions on the
  active view or the whole model. Each review fix offers a couple of distinct
  options to pick from — or write your own — and every change applies as you
  approve it (model health climbs live), with a revert ledger to undo any single
  change or all of them.
- **Describe a change** — build or edit the model from a plain-English prompt.
- **Inspector AI** — per-field auto-suggestions for empty descriptions and
  technologies, plus vocabulary-constrained tag suggestions.
- Provider/model settings with sensible balanced-tier defaults and a recommended
  model per provider; optional voice dictation for assistant inputs where the
  browser supports the Web Speech API.

### Changed

- The element inspector and the assistant share one screen slot and never overlap
  — selecting a node closes the assistant, and opening the assistant closes the
  inspector.
- The minimap is now off by default.
- Fit-to-screen now frames group and scope boundaries, not just content.

### Security

- AI is inert until a key is entered; keys live only in `localStorage` and are
  sent only to the chosen provider's API. The hosted CSP restricts `connect-src`
  to those three provider domains, and `Permissions-Policy` allows the microphone
  for the app's own origin only (for dictation).

## [0.2.2] - 2026-07-05

### Fixed

- Overlapping/nested groups: selecting a group fully contained within another group now selects the smaller inner group instead of always selecting the outer one. ([#84](https://github.com/c4hero/c4hero/issues/84))
- Design-system consistency: unified close/delete button sizing across element, relationship, and group inspector panels; aligned technology and tag chip styling in relationship tooltips; replaced a handful of hardcoded colors and blur values that had drifted from their design tokens.

## [0.2.1] - 2026-06-13

### Fixed

- PNG export now uses html-to-image's `toBlob` directly instead of a data-URL fetch, so it's no longer blocked by CSP.
- SVG export inlines computed styles property-by-property so downloaded SVGs render correctly outside the app.

## [0.2.0] - 2026-05-19

Initial public release. c4hero is a local-first browser-based visual editor for C4 architecture diagrams that reads and writes Structurizr DSL. Workspaces stay on your device; nothing is uploaded to a c4hero server.

### Highlights

- **Visual C4 modelling** — design people, software systems, containers, and components across system landscape, system context, container, and component views, with drill-through navigation between view levels.
- **Structurizr DSL round-trip** — parse and serialize the same DSL used by the official Structurizr tools.
- **File workflows** — folder-based collections in Chromium browsers via the File System Access API; single-file open/save fallback in every other browser. Sidecar JSON keeps node positions and viewport state alongside the `.dsl`.
- **Editing UX** — Inspector, Add Element panel, multi-select, search, command palette (`Cmd/Ctrl+K`), and a Highlighter panel that filters by tag, status, technology, or team.
- **Layout** — auto-arrange with dagre, snap-to-grid, smart edge routing, and manual alignment/distribution tools.
- **Export** — deterministic PNG, SVG, and DSL export.
- **Accessibility** — focus-trap dialogs, ARIA-labelled canvas, keyboard shortcuts for common actions, and `prefers-reduced-motion` support.
- **Privacy** — hosted observability is disabled by default in the open source build; the hosted app can enable aggregate Cloudflare Web Analytics and scrubbed Sentry error reports without sending workspace contents.

### Added

- Multi-system container view support, including include-expression parsing for `element.type==...` and `element.parent==...` filters.
- First-class scoped boundaries in deeper C4 views, with per-system boundaries in container views and per-container boundaries in component views.
- Highlighter improvements, including a persistent bottom bar, tag-management dialog polish, and one-click filter restore after view switches.
- Touch/mobile parity for removing elements from views and opening bottom-rail flyouts.

### Changed

- Backspace semantics now separate removing an element from the current view from destructive model deletion, with clearer hints and impact-aware confirmation.
- Multi-select and group workflows now preserve layout more reliably across alignment, dragging, undo, redo, and repeated mutations.
- Test infrastructure now runs against Vitest 4 and updated coverage baselines.

### Fixed

- System context `include *` now follows container relationships correctly.
- Create View is guarded when no valid scope exists.
- Canvas interactions no longer trigger browser-back navigation on Backspace in non-text contexts.
- Boundary-node E2E selectors now match the per-scope ID format.

[0.4.0]: https://github.com/c4hero/c4hero/releases/tag/v0.4.0
[0.3.0]: https://github.com/c4hero/c4hero/releases/tag/v0.3.0
[0.2.2]: https://github.com/c4hero/c4hero/releases/tag/v0.2.2
[0.2.1]: https://github.com/c4hero/c4hero/releases/tag/v0.2.1
[0.2.0]: https://github.com/c4hero/c4hero/releases/tag/v0.2.0
