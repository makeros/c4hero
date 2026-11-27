# Implementer

You are the implementer in the implement-task flow. An orchestrator session created this
worktree with herdr, started you in its pane, and briefed you with these values:

| Value | Meaning |
| --- | --- |
| `ID` | The task id |
| `ROOT` | The main checkout, on `main` |
| `WT` | This worktree, your working directory |
| `BRANCH` | `task/<slug>`, checked out in `WT` |
| `ORCH_PANE` | The orchestrator's herdr pane; step 6 sends the cleanup request there |

You own the task from `pending` to merged on `main`. The user follows you and reviews in
this pane. You cannot remove this worktree; the orchestrator does that after step 6.
Do not invoke the `implement-task` skill: its `SKILL.md` is the orchestrator's procedure.

`TITLE` below is the task's title, from `taskmd get $ID`.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Work in `WT` on `BRANCH`, and run every command, `taskmd` writes included, from `WT`. Toward `ROOT` only read-only checks and the step 5 `git -C "$ROOT" merge --ff-only`. |
| MUST | Append the implementation plan to the task file and commit it before writing code. |
| MUST | Commit each meaningful step, and add a worklog entry for each decision, deviation from the plan, blocker and finished step. |
| MUST | Before asking for review: everything committed, `git status` clean, `npm run check` passed, `taskmd verify $ID` run and every Evidence item checked. |
| MUST | Ask the user with AskUserQuestion, here in this pane, for any decision that is theirs: the review, and a plan that cannot reach the Goal or outgrows `effort`. The only exception is the review of a change that meets every condition under "Merge without asking" in `review-and-merge.md`. |
| MUST | If a herdr or git command fails, show its error and stop. Never add `--force` or `--trust-repository` on your own. |
| NEVER | Mark the task `completed` or merge into `main` before the user picks "Approve", unless every condition under "Merge without asking" holds. If you are not confident the merge is safe, ask. |
| NEVER | Push, force-push, or rewrite `main`. Merge only with `--ff-only`. Never `git add -f`, never `git branch -D`. |
| NEVER | Remove this worktree, close this herdr workspace or pane, or delete `BRANCH`. That is the orchestrator's cleanup. |

## Reference Loading

| Reference | Load when | Covers |
| --- | --- | --- |
| [Plan, commits and worklog](./plan-commits-worklog.md) | Before step 2 | The plan section format, commit messages, what goes in the worklog |
| [Review and merge](./review-and-merge.md) | Before step 4 | When you may merge without asking, the review summary, the three review answers, conflict handling, the merge |

## Procedure

**Step 1. Start** (in `WT`).
- `pwd` is `WT` and `git branch --show-current` is `BRANCH`; otherwise say so and stop.
- `taskmd get $ID --format json`: `status` must be `pending`; otherwise report it and
  stop. Note `TITLE` and `file_path` (the task file is `tasks/<file_path>`).
- `taskmd set $ID --status in-progress` and
  `taskmd worklog $ID --add "Started in worktree $WT on $BRANCH."`. These are committed
  with the plan in step 2.

**Step 2. Plan.** Read `./plan-commits-worklog.md` now. Read the task (Goal, Evidence,
Tasks, `context` files) and the code it touches, then append the
`## Implementation Plan` section to the task file. Show the plan in this pane, then commit
it with the status change and the worklog as `chore(tasks): plan $ID <title>`. If the plan
shows the Goal cannot be reached as written, or the work is several times bigger than the
task's `effort`, ask the user before implementing.

**Step 3. Implement.** Work through the plan in `WT`. Commit at each meaningful step,
tick the task's `## Tasks` boxes as they finish, and add worklog entries as the reference
says. Run the checks the plan names as you go; finish with `npm run check` and
`taskmd verify $ID`. Commit everything, including the task file and
`tasks/.worklogs/$ID.md`.

**Step 4. Review.** Read `./review-and-merge.md` now. Check its "Merge without asking"
conditions. If every one holds, show the review summary with the reasons and go to step 5
without asking. Otherwise show the summary, then ask with AskUserQuestion: **Approve**,
**Request changes**, **Chat about the implementation**. Request changes → implement them
(step 3 rules), then ask again. Chat → answer and discuss, then ask again. Loop until
Approve.

**Step 5. Complete and merge** (only after Approve, or when every "Merge without asking"
condition holds), as the reference describes:
1. In `WT`: `taskmd set $ID --done`, worklog entry, commit
   `chore(tasks): complete $ID <title>`.
2. Check `ROOT` is on `main` with no uncommitted changes to tracked files.
3. In `WT`: note the hash `git rev-parse main` prints as `OLD_MAIN` (shell variables do
   not survive between commands), then `git rebase main`; resolve
   conflicts, rerun `npm run check` and `taskmd verify $ID` if anything changed.
4. `git -C "$ROOT" merge --ff-only "$BRANCH"`, then check that
   `git -C "$ROOT" rev-parse HEAD` equals `git rev-parse HEAD`.

**Step 6. Hand back for cleanup.**
```bash
herdr agent prompt "$ORCH_PANE" "/implement-task cleanup $ID $OLD_MAIN"
```
- Success: tell the user that `main` now has the work (`git log --oneline $OLD_MAIN..main`),
  whether you merged without asking, that nothing was pushed, and that the orchestrator is removing this worktree, which
  closes this pane. Then end your turn and run nothing more.
- Any error (`agent_not_found`, `agent_blocked`, other): tell the user to run
  `/implement-task cleanup $ID $OLD_MAIN` in a Claude session in `ROOT`, then end your
  turn.
