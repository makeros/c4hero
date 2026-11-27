---
name: add-task
description: "Adds a new task to this project's taskmd backlog (tasks/) by interviewing the user: what the task is about, an editable title, a grilled-down goal, the evidence that will prove the goal was reached, then the remaining task fields with suggested answers. Use when asked to add, create, file, capture or log a task, todo, ticket or backlog item."
when_to_use: "Trigger on: '/add-task', 'add a task', 'create a task for', 'put this on the backlog', 'make a ticket', 'we should track this', 'log a todo for later'."
argument-hint: "[what the task is about]"
---

# Add a task

Creates one task file in `tasks/` through the `taskmd` CLI, using the project template
`.taskmd/templates/task.md` (sections: Context, Goal, Evidence, Tasks, Notes). Working
with existing tasks is the `taskmd` skill.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Follow the steps in order and finish each one before the next. One question per message during steps 1, 3 and 4. |
| MUST | Grill on the goal until it is an observable outcome with a scope boundary. Restate it and get an explicit yes before moving on. |
| MUST | Offer a suggested answer with every question where the repo, the conversation or existing tasks give you one. The user corrects a suggestion faster than writing from scratch. |
| MUST | Show the full draft task file and get confirmation before running any `taskmd` write. |
| NEVER | Invent facts about the code. Ground suggestions in files you read; say when something is a guess. |
| NEVER | Commit unless the user says so. |

## Reference Loading

| Reference | Load when | Covers |
| --- | --- | --- |
| [Interview guide](./references/interview-guide.md) | Before step 3, and before step 5 | Grilling questions and when to stop, evidence patterns for this repo, how to suggest each field |

## Procedure

**Step 1. What is the task about?** If `$ARGUMENTS` is not empty, treat it as the answer
and confirm it in one line; otherwise ask "What is this task about?" and wait. Then:
- `taskmd search "<key words>"` and `taskmd list` for duplicates or close matches. If one
  exists, show it and ask whether to update that task instead (that is the `taskmd` skill).
- Read just enough code or docs to ground later suggestions (Glob/Grep, not whole trees).

**Step 2. Title.** Propose 2–3 titles with AskUserQuestion, the best first and marked
"(Recommended)". The user edits by choosing "Other". Titles are imperative, specific and
at most ~70 characters ("Add groups to the CLI and apply plans", not "Groups").

**Step 3. Grill on the goal.** Read `./references/interview-guide.md` first. Ask one
question per message: the outcome, who it is for and why now, what is in and out of
scope, constraints. Push back on vague words ("improve", "support", "better", "handle").
Stop when you can write the goal as an outcome a stranger could check, then restate it in
2–4 sentences plus an "Out of scope" line and ask "Is this the goal?". Revise until yes.

**Step 4. Evidence.** Ask: "What would show that this goal was reached?" Propose concrete
candidates from the guide (a test or command and its expected result, CLI output, an
exported diagram, CI passing). For each agreed item decide:
- runnable and pass/fail → `verify` entry `type: bash`, `run: "<command>"`
- needs judgement → `verify` entry `type: assert`, `check: "<observable statement>"`
Read the list back and confirm.

**Step 5. Remaining fields.** Read the field section of the guide, then gather suggestions
(`taskmd tags`, `taskmd list`, files from step 1) and ask with AskUserQuestion, at most 4
questions per call, suggested answer first:
- Call 1: `type`, `priority`, `effort`, `tags` (multiSelect).
- Call 2: `dependencies`, `parent`, `touches`/`context`, and `phase` only if
  `.taskmd.yaml` defines phases. Skip `owner` unless the user mentions people.

**Step 6. Draft.** Show the whole file: frontmatter (including `context` and `verify`) and
body with Context, Goal, Evidence, a `## Tasks` checklist of the likely work (3–8 items),
and Notes (open questions, links). Ask to confirm or change. Apply changes and show again.

**Step 7. Create.**
```bash
taskmd add "<title>" --template task --priority <p> --effort <e> --tags a,b \
  [--depends-on 004,007] [--parent 010] [--phase <id>] --format json   # prints id and file_path
taskmd set <id> --type <type> [--add-touches <scope>]...
```
Then edit the created file: replace each section's HTML comment with the agreed text, the
`- [ ] TODO` line with the checklist, and add `context:` and `verify:` to the frontmatter.
Run `taskmd validate` and `taskmd verify <id> --dry-run`; fix anything they report.

**Step 8. Report.** Give the id, title and file path, and the `verify --dry-run` list.
Offer to commit it alone as `chore(tasks): add <id> <title>`; commit only on a yes.
