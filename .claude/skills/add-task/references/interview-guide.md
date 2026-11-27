# Interview guide for add-task

Load before step 3 (goal) and before step 5 (fields).

## Grilling on the goal

Ask one question per message. Pick the next question from what is still unclear; do not
read the list out. Each answer should remove one ambiguity.

| Area | Questions |
| --- | --- |
| Outcome | When this is done, what can someone do, see or rely on that they cannot today? What changes for the user of c4hero, the CLI, the plugin or CI? |
| Trigger | What happened that made this a task now: a bug, a request, a limitation hit while working? Is there an example (a workspace, a command, an issue)? |
| Who | Who benefits: app users, CLI or plugin users (agents), maintainers, CI? |
| Scope in | What is the smallest version that still reaches the outcome? |
| Scope out | What will this deliberately not do? What is a follow-up task instead? |
| Constraints | Must anything stay unchanged (DSL round-trip, the in-app AI, existing CLI output, the plugin's committed bundle)? Any deadline or dependency on another task? |
| Risk | What could make this harder than it looks? What is unknown and needs a spike first? |

**Push back on vague words.** "Improve", "support", "handle", "better", "clean up",
"refactor" are not outcomes. Ask: "Improve how? What would you measure or see?"

**When to stop.** Stop when the goal states an outcome a stranger could check, names
what is out of scope, and nothing in the user's answers contradicts it. If the user says
"enough", stop, restate what you have and mark open points under Notes.

**Goal shape:**

> When this is done, <who> can <do/see what>, because <what exists or changed>.
> Out of scope: <what is not included>.

If the work turns out to be several outcomes, propose splitting it into separate tasks
(or a parent task with children) before going on.

## Evidence patterns for this repository

Prefer evidence that runs. Suggest from these, adjusted to the task:

| Kind of change | Evidence | verify entry |
| --- | --- | --- |
| CLI command or plan op | Unit tests pass | `bash`: `npx vitest run src/cli` |
| CLI behaviour seen by agents | A command prints the expected JSON | `bash`: `node plugins/c4hero/bin/c4hero.mjs <cmd> ...` on a scratch workspace; `assert` for the expected fields |
| Plugin bundle changed | Bundle is fresh | `bash`: `npm run build:plugin && git diff --exit-code -- plugins/c4hero/bin plugins/c4hero/viewer` |
| Skill DSL examples | Examples still check | `bash`: `node scripts/check-skill-dsl-examples.mjs` |
| App UI | E2E or a screenshot of the changed screen | `bash`: `npx playwright test e2e/<spec>`; `assert` for what the screenshot shows |
| Rendering or export | An exported PNG/SVG of a view shows the result | `assert`: "Exporting `<view>` shows ..." |
| Skill, command or hook | A request phrased without naming it routes to it; the hook fires | `assert` for each observed behaviour |
| Whole repo health | Lint, typecheck, tests, build | `bash`: `npm run check` |
| CI | The workflow passes on main | `assert`: "CI run on main for <commit> is green" |

An `assert` check is a single observable statement ("`c4hero views` lists `renderAs:
sequence` for the view"), never "it works".

## Suggesting the remaining fields

| Field | Values | How to suggest |
| --- | --- | --- |
| `type` | feature, bug, improvement, chore, docs | New capability → feature; broken behaviour → bug; better existing behaviour → improvement; CI, tooling, upkeep → chore; docs only → docs |
| `priority` | low, medium, high, critical | Blocks other tasks or users today → high; unblocks a planned task → medium/high; nice to have → low; broken main or data loss → critical |
| `effort` | small (< 2h), medium (2–8h), large (> 8h) | From the `## Tasks` list and the files touched; above ~8 subtasks or several layers (store, CLI, docs, bundle) → large, and offer to split |
| `tags` | lowercase, hyphenated | Reuse `taskmd tags` first. Common here: `plugin`, `cli`, `app`, `skill`, `hook`, `ci`, `docs`, `export` |
| `dependencies` | task ids | Tasks whose output this one needs. Check `taskmd list --status pending` |
| `parent` | task id | Only when an epic task already groups this work |
| `phase` | id from `.taskmd.yaml` | Only if phases are configured; otherwise skip the question |
| `touches` | scope ids such as `cli/apply`, `plugin/skills` | Code areas the task changes; used to spot parallel-work conflicts |
| `context` | file paths | Files the implementer should read first, from step 1 |
| `owner` | free text | Ask only if the user mentions who will do it |
