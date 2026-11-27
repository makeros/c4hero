---
name: taskmd
description: "Works with this project's tasks in tasks/ through the taskmd CLI: what to work on next, task status and details, starting, updating, verifying and completing a task, and the board or dependency graph. Use when asked what to do next, what is left, about a task's status or fields, to mark a task in progress, finished, blocked or cancelled, or to re-prioritise the backlog. Adding a new task is the add-task skill; implementing one is implement-task."
when_to_use: "Trigger on: 'what's next', 'what is left', 'show the tasks/board/backlog', 'set 007 to in progress', 'mark it done', 'is 012 finished', 'change the priority of', 'add a dependency', 'verify the task', a task id such as 004 mentioned in a request."
---

# Working with tasks (taskmd)

The project's tasks are markdown files in `tasks/`, managed with the `taskmd` CLI
(`.taskmd.yaml` at the repo root, templates in `.taskmd/templates/`). Task files are
committed with the code. Field reference: `tasks/TASKMD_SPEC.md`; CLI help:
`taskmd <command> --help`.

## Exclusions

- **Creating a task** goes through the `add-task` skill (it interviews the user). Use a
  bare `taskmd add` only when the user explicitly asks to skip the interview.
- **Implementing a task** (worktree, plan, commits, review, merge) is the
  `implement-task` skill. This skill only changes the task's status and fields.
- Deleting (`taskmd rm`) or archiving (`taskmd archive`) only on an explicit request.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Change frontmatter through `taskmd set` whenever it has a flag: status, priority, effort, type, title, tags, touches, dependencies, parent, phase, owner, PRs. |
| MUST | Edit by hand only the body sections and the `context` and `verify` fields (no CLI flag), then run `taskmd validate`. |
| MUST | Before completing a task, run `taskmd verify <id>`, judge every `assert` check against the task's Evidence section, and show the user the evidence. Complete only when all of it holds. |
| MUST | Move a task to `in-progress` when work on it starts, and tick its `## Tasks` checkboxes as subtasks finish. |
| NEVER | Mark a task `completed` because the code was written. Done means the Evidence holds. |
| NEVER | Commit task changes unless the user asks. When they do, put a task's changes in the same commit as the work it describes; a task-only change is `chore(tasks): ...`. |

## Commands

```bash
taskmd list                                   # all tasks
taskmd list --status pending --priority high  # filter shortcuts
taskmd list --filter tag=cli --filter "effort<=medium" --sort priority -r  # tag is singular
taskmd next                                   # recommended next task (respects dependencies)
taskmd get <id>                               # full task, --format json for fields
taskmd board                                  # kanban view
taskmd graph --format ascii                   # dependency graph
taskmd search "<text>"                        # full-text search
taskmd set <id> --status in-progress          # start
taskmd set <id> --priority high --effort large --add-tag cli --add-touches cli/apply
taskmd set <id> --depends-on 004,007          # replaces the dependency list
taskmd verify <id> [--dry-run]                # run bash checks, list assert checks
taskmd set <id> --done --verify               # complete after verify passes
taskmd validate                               # after any hand edit
taskmd commit-msg <id>                        # conventional commit message for the task
```

## Procedure

**What to work on.** Run `taskmd next`; show its pick and the runner-up with id, title,
priority and why (dependencies met, priority). For "what is left", run `taskmd list`
grouped by status, or `taskmd board`.

**Start a task.** To implement it, use `implement-task`. To only mark it started:
`taskmd get <id>`; if a dependency is not `completed`, say so and ask first. Then
`taskmd set <id> --status in-progress`.

**Update a task.** Use `taskmd set` for fields it covers. For Goal, Evidence, Tasks or
Notes, edit the file and keep the sections in the template's order (Context, Goal,
Evidence, Tasks, Notes). A changed Evidence section needs matching `verify` entries:
runnable checks as `type: bash` with `run`, judged ones as `type: assert` with `check`.
Run `taskmd validate`.

**Complete a task.**
1. `taskmd verify <id> --all`; every bash check must pass.
2. For each `assert` check and each Evidence item, gather the proof (command output,
   test run, screenshot) and show it.
3. Tick the remaining `## Tasks` boxes that are truly done.
4. `taskmd set <id> --done`, then `taskmd validate`.
If something fails, leave the status, report what is missing, and offer to set
`--status blocked` with a note under `## Notes`.

**Block or cancel.** `taskmd set <id> --status blocked|cancelled` and record the reason
under `## Notes`.
