# c4hero for Claude Code

Lets Claude Code model C4 architecture in Structurizr DSL through the `c4hero` CLI instead of hand-editing text, and checks every `.dsl` change automatically.

## Install

```
/plugin marketplace add c4hero/c4hero
/plugin install c4hero@c4hero
```

From a local clone:

```
/plugin marketplace add ./path/to/c4hero
/plugin install c4hero@c4hero
```

No build step: the CLI bundle (`bin/c4hero.mjs`) and the export viewer (`viewer/`) are committed.

## Requirements

- Node.js 22 or newer.
- For `export` and the visual pass of `/c4hero:review-model` (skipped without one): a Chromium-family browser (Chrome, Chromium, Edge, Brave). Set `C4HERO_BROWSER` to its executable path to override auto-detection.

## What is included

- Skills: `c4hero-modeling` (CLI workflow and C4 rules), `structurizr-dsl` (syntax reference for hand edits), `model-from-codebase` (derive a model, with deployment environments and views, from manifests, infrastructure files and docs).
- Commands: `/c4hero:bootstrap` (create the first model of a repository that has none), `/c4hero:drift` (check what the current branch changed against the model and propose a plan for the drift), `/c4hero:link-docs`, `/c4hero:review-model` (C4 rules, rendered views and a health score, then asks you for missing descriptions, owners and statuses), `/c4hero:sync-from-code`, `/c4hero:trace` (trace a scenario such as checkout through the code and draw it as a sequence diagram), `/c4hero:export` (one view, several, or `all` in one browser session), `/c4hero:docs` (write or update `docs/architecture/README.md` with every view's diagram and element table, linked to the main software system).
- Agent: `architecture-modeler` for multi-step modelling jobs.
- Hooks:
  - Before Edit, Write or MultiEdit on a `.c4hero.json` sidecar, denies the edit and tells Claude to change the sidecar through the CLI (`view update --render-as/--sequence-order`, `apply --plan`) instead. The app and CLI still write the sidecar, and writes made through Bash are not blocked.
  - After Edit, Write or MultiEdit on a `.dsl` file, runs `c4hero check`. Parse and integrity errors are returned to Claude (exit 2) with the exact command to re-run, so it fixes them. Lines the parser tolerates but cannot model are only noted on stderr.
  - Before Claude stops, runs `c4hero check --fast` on every `.dsl` file git reports as modified, added, renamed or untracked, which catches changes made through Bash (sed, heredocs, scripts). Errors are returned to Claude (exit 2) and it keeps working to fix them. It blocks at most once per turn, does nothing outside a git repository, and adds about 40 ms when no `.dsl` file changed.
  - Both `.dsl` hooks validate workspaces split with `!include`: an edited included file is checked through the workspace that includes it, and each error names the file it is in. A git or CLI failure or timeout never blocks.

## See your diagrams

The plugin edits the `.dsl` file; to see the diagrams, open that file's folder in the c4hero app. There are two ways to do this:

- **app.c4hero.com.** Open [app.c4hero.com](https://app.c4hero.com) in a Chromium-family browser (Chrome, Edge, Brave, Arc, Opera), click **Open collection** and pick the folder that holds the `.dsl` file itself (files in subfolders are not listed). Grant read and write access when the browser asks. While the tab is visible, the app reloads within a second when Claude changes the `.dsl` or `.c4hero.json`. Firefox and Safari can only open a single `.dsl` file (**Open .dsl file**), which does not reload after changes, so reopen it to see them.
- **A local clone.** In a clone of this repository run `npm install`, then `npm run dev -- --workspace <folder>`. The app opens at `http://localhost:3004`; the first time, pick that folder in the browser's folder picker, and later starts reopen it without asking. This also needs a Chromium-family browser. Add `--terminal` (macOS and Linux only) to run `claude` in a panel next to the diagram; see [Local development](../../README.md#local-development).

Either way the browser reads the folder directly; the files are not uploaded.

## CLI quickstart

Inside Claude Code the skills, commands and agent run the bundle as `node "${CLAUDE_PLUGIN_ROOT}/bin/c4hero.mjs"`; Claude resolves the variable for you.

From a shell, call the bundle by its path. The installed plugin lives in the Claude Code plugin cache; `claude plugin list --json` prints it as `installPath` for the `c4hero@c4hero` entry:

```
C4HERO="$(claude plugin list --json | jq -r '.[] | select(.id == "c4hero@c4hero") | .installPath')/bin/c4hero.mjs"
node "$C4HERO" list --pretty
node "$C4HERO" check
```

Inside a clone of this repository, run the committed bundle directly (this path only exists there):

```
node plugins/c4hero/bin/c4hero.mjs init --help
node plugins/c4hero/bin/c4hero.mjs export --help
```

Every command prints JSON (`--pretty` for humans). `c4hero help` lists all commands and `c4hero help <command>` shows flags.

## Known limitations

- Files with comments, `!docs`, `!adrs` or `!identifiers` are refused by mutating commands, because re-serialising would drop them. Pass `--force` to accept the loss, or edit by hand (see the `structurizr-dsl` skill).
- Workspaces split with `!include` can be read, checked and exported, but mutating commands refuse them even with `--force`; edit their files by hand. Only local includes are resolved, and a directory include reads only its `.dsl` files.
- Relationships are addressed as `src->dst` (plus `--description` for parallel edges). Their ids are regenerated on every parse and are not stable.
- Deployment environments cannot be removed through the CLI.
- Large views can produce very large SVG exports.

## Changelog

[CHANGELOG.md](CHANGELOG.md) lists what changed in each plugin version. To release a version, follow [Releasing the Claude Code Plugin](../../CONTRIBUTING.md#releasing-the-claude-code-plugin).

## License

Apache-2.0
