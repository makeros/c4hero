---
name: implement-task
description: "Implements one pending taskmd task from tasks/ end to end: takes a task id or \"next\", works in a herdr worktree, appends an implementation plan to the task, implements it with commits and worklog entries, asks the user to review, and on approval completes the task, merges the branch into main and removes the worktree. Use when asked to implement, build or do a task, or to work on the next task."
when_to_use: "Trigger on: '/implement-task 012', '/implement-task next', 'implement task 012', 'do task 007', 'work on the next task', 'pick up the next task and build it'. Not for changing a task's fields or status alone (taskmd skill) or adding a task (add-task)."
argument-hint: "<task-id | next>"
---

# Implement a task

Takes one task from `tasks/` from `pending` to merged on `main`. Task fields and status
changes outside this flow are the `taskmd` skill; new tasks are `add-task`.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Work only on a task whose status is `pending`. Any other status, or no pending task for `next`: report it and stop. |
| MUST | Do all implementation in a worktree created with `herdr worktree create`, then copy the main checkout's git-ignored files into it with `./scripts/copy-ignored.sh`. Herdr is the user's choice for this flow: do not ask herdr-vs-plain git. |
| MUST | If a herdr or git command fails, show its error and stop. Never fall back to plain `git worktree add`, never add `--trust-repository` or `--force` on your own. |
| MUST | Append the implementation plan to the task file and commit it before writing code. |
| MUST | Run `taskmd` writes from inside the worktree (`cd` there first). |
| MUST | Commit each meaningful step, and add a worklog entry for each decision, deviation from the plan, blocker and finished step. |
| MUST | Before asking for review: everything committed, `git status` clean, `taskmd verify <id>` run and every Evidence item checked. |
| NEVER | Mark the task `completed`, merge into `main` or remove the worktree before the user picks "Approve". |
| NEVER | Push, force-push, or rewrite `main`. Merge only with `--ff-only`. |

## Reference Loading

| Reference | Load when | Covers |
| --- | --- | --- |
| [Plan, commits and worklog](./references/plan-commits-worklog.md) | Before step 4 | The plan section format, commit messages, what goes in the worklog |
| [Review and merge](./references/review-and-merge.md) | Before step 6 | The review summary, the three review answers, conflict handling, merge and cleanup |

## Procedure

Variables used below: `ROOT` is the main checkout (`git rev-parse --show-toplevel` from
the repo root), `ID` and `TITLE` the task's id and title, `SLUG` the task file name without `.md` (for example
`012-block-hand-edits-to-c4hero-json-with-a-pretooluse`), `WT="$ROOT/.worktrees/$SLUG"`,
`BRANCH="task/$SLUG"`.

**Step 1. Pick the task** (in `ROOT`).
- Argument `next`: `taskmd next --filter status=pending --limit 1 --format json`. Empty
  list → say there is no pending task ready to start, and stop.
- Argument is an id: `taskmd get <id> --format json`. Not found, or `status` (and
  `effective_status`, when set) is not `pending` → report the status and stop.
- No argument: ask for a task id or `next`.
- If `.dependencies.depends_on` lists a task that is not `completed`, say so and ask
  whether to go on.
Show the id, title and Goal in one short block.

**Step 2. Check the start point.** `git -C "$ROOT" branch --show-current` must be `main`.
If `BRANCH` or `WT` already exists, report it and stop.

**Step 3. Create the worktree.**
```bash
herdr worktree create --cwd "$ROOT" --branch "$BRANCH" --base main \
  --path "$WT" --label "$ID $TITLE" --no-focus
"$ROOT/.claude/skills/implement-task/scripts/copy-ignored.sh" "$ROOT" "$WT"
cd "$WT" && git status --short     # must print nothing
```
Keep `result.workspace.workspace_id` from the JSON (`WORKSPACE`); step 8 needs it. Then,
in `WT`: `taskmd set <ID> --status in-progress` and
`taskmd worklog <ID> --add "Started in worktree $WT on $BRANCH."`.

**Step 4. Plan.** Read `./references/plan-commits-worklog.md` now. Read the task (Goal,
Evidence, Tasks, `context` files) and the code it touches, then append the
`## Implementation Plan` section to the task file. Show the plan in chat, commit it with
the status change and the worklog as `chore(tasks): plan <ID> <title>`.

**Step 5. Implement.** Work through the plan in `WT`. Commit at each meaningful step,
tick the task's `## Tasks` boxes as they finish, and add worklog entries as the
reference says. Run the checks the plan names as you go; finish with `npm run check` and
`taskmd verify <ID>`. Commit everything, including the task file and
`tasks/.worklogs/<ID>.md`.

**Step 6. Review.** Read `./references/review-and-merge.md` now. Show the review summary,
then ask with AskUserQuestion: **Approve**, **Request changes**, **Chat about the
implementation**. Request changes → implement them (step 5 rules), then ask again. Chat
→ answer and discuss, then ask again. Loop until Approve.

**Step 7. Complete and merge** (only after Approve), as the reference describes:
1. In `WT`: `taskmd set <ID> --done`, worklog entry, commit `chore(tasks): complete <ID> <title>`.
2. In `WT`: `git rebase main`; resolve conflicts, rerun `npm run check` and
   `taskmd verify <ID>` if anything changed.
3. In `ROOT`: `git merge --ff-only "$BRANCH"`.

**Step 8. Clean up.** `cd "$ROOT"`, `herdr worktree remove --workspace "$WORKSPACE"`,
`git branch -d "$BRANCH"`. Report: the task id and title, the commits now on `main`
(`git log --oneline <old-main>..main`), and that nothing was pushed.
