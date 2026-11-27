---
name: implement-task
description: "Implements one pending taskmd task from tasks/ end to end through a second Claude agent: takes a task id or \"next\", creates a herdr worktree, starts an implementer agent in that worktree's pane and briefs it. The implementer appends an implementation plan, implements with commits and worklog entries, runs the review with the user in its pane (skipped only when tests and evidence leave no doubt the merge is safe) and, on approval, completes the task and fast-forwards main; it then hands back here and this session removes the worktree. Use when asked to implement, build or do a task, or to work on the next task."
when_to_use: "Trigger on: '/implement-task 012', '/implement-task next', '/implement-task cleanup 012', 'implement task 012', 'do task 007', 'work on the next task', 'pick up the next task and build it'. Not for changing a task's fields or status alone (taskmd skill) or adding a task (add-task)."
argument-hint: "<task-id | next | cleanup <task-id> [old-main]>"
---

# Implement a task

**If your working directory is a task worktree (`.worktrees/<slug>` on a `task/` branch),
you are the implementer: stop reading this file and follow
[implementer.md](./references/implementer.md).**

Takes one task from `tasks/` from `pending` to merged on `main`, with two agents:

| Agent | Runs in | Does |
| --- | --- | --- |
| Orchestrator (this session) | The main checkout | Picks the task, creates the herdr worktree, starts the implementer in it and briefs it. Later removes the worktree. |
| Implementer (a new Claude agent) | The worktree's herdr pane | Follows [implementer.md](./references/implementer.md): plans, implements, reviews with the user in its pane (or merges without asking when every safe-merge condition holds), completes the task, fast-forwards `main`, then sends `/implement-task cleanup <ID> <old-main>` back here. |

An agent cannot remove the worktree it runs in, so cleanup comes back to the orchestrator.
Task fields and status changes outside this flow are the `taskmd` skill; new tasks are
`add-task`.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Run inside Herdr: `test "${HERDR_ENV:-}" = 1`. Otherwise say this flow needs Herdr and stop. |
| MUST | Start only a task whose status is `pending`. Any other status, or no pending task for `next`: report it and stop. |
| MUST | Create the worktree with `herdr worktree create`, then copy the main checkout's git-ignored files into it with `./scripts/copy-ignored.sh`. Herdr is the user's choice for this flow: do not ask herdr-vs-plain git. |
| MUST | If a herdr or git command fails, show its error and stop, except where a step names the error. Never fall back to plain `git worktree add`, never add `--trust-repository` or `--force` on your own. |
| MUST | Start the implementer with `--kind claude` and `-- --permission-mode auto`, and brief it with the step 5 prompt. Every implementation instruction lives in `references/implementer.md`; the prompt points there and passes the values, nothing else. |
| NEVER | Plan, implement, commit or run `taskmd` writes in the worktree yourself. |
| NEVER | Answer the implementer's questions, approval prompts or review dialog for the user (`agent send-keys`, a second `agent prompt`). Tell the user it is waiting and let them answer in its pane. |
| NEVER | Remove the worktree or delete the branch unless the branch is merged into `main` and the task is `completed` there. |
| NEVER | Push, force-push or rewrite `main`. |

## Reference Loading

| Reference | Load when | Covers |
| --- | --- | --- |
| [Implementer](./references/implementer.md) | Never, as the orchestrator; the implementer reads it | The implementer's full procedure and rules |
| [Plan, commits and worklog](./references/plan-commits-worklog.md) | Never, as the orchestrator | Loaded by the implementer before it plans |
| [Review and merge](./references/review-and-merge.md) | Never, as the orchestrator | Loaded by the implementer before it asks for review |

## Procedure: start (`<task-id>` or `next`)

Variables used below: `ROOT` is the main checkout (`git rev-parse --show-toplevel` from
the repo root), `ID` and `TITLE` the task's id and title, `SLUG` the task's `file_path`
without `.md` (for example `012-block-hand-edits-to-c4hero-json-with-a-pretooluse`),
`WT="$ROOT/.worktrees/$SLUG"`, `BRANCH="task/$SLUG"`, `AGENT="task-$ID"` (the
implementer's herdr name), `ORCH_PANE="$HERDR_PANE_ID"` (this session's pane).

**Step 1. Pick the task** (in `ROOT`).
- Argument `next`: `taskmd next --filter status=pending --limit 1 --format json`. Empty
  list → say there is no pending task ready to start, and stop.
- Argument is an id: `taskmd get <id> --format json`. Not found, or `status` (and
  `effective_status`, when set) is not `pending` → report the status and stop.
- No argument: ask for a task id or `next`.
- If `.dependencies.depends_on` lists a task that is not `completed`, say so and ask
  whether to go on.
Show the id, title and Goal in one short block.

**Step 2. Check the start point.** Each must hold; otherwise report it and stop.
- `git -C "$ROOT" branch --show-current` is `main`.
- Neither `BRANCH` nor `WT` exists.
- `git -C "$ROOT" status --porcelain -- .claude/skills/implement-task` prints nothing.
  The worktree is checked out from the `main` commit, so the implementer reads the
  committed copy of these instructions and would not see uncommitted edits.

**Step 3. Create the worktree.**
```bash
herdr worktree create --cwd "$ROOT" --branch "$BRANCH" --base main \
  --path "$WT" --label "$ID $TITLE" --no-focus
"$ROOT/.claude/skills/implement-task/scripts/copy-ignored.sh" "$ROOT" "$WT"
git -C "$WT" status --short     # must print nothing
```
From the create JSON keep `result.workspace.workspace_id` (`WORKSPACE`) and
`result.root_pane.pane_id` (`PANE`). `result.root_pane.cwd` must be `WT`.

**Step 4. Start the implementer** in the worktree's root pane:
```bash
herdr agent start "$AGENT" --kind claude --pane "$PANE" --timeout 60000 \
  -- --permission-mode auto
```
Success returns `agent_status` `idle`, `cwd` equal to `WT`, and `argv`
`["claude","--permission-mode","auto"]`. If it returns `agent_not_ready`, Claude is held
by a startup dialog: show the user what it asks
(`herdr agent read "$AGENT" --source recent-unwrapped --lines 40`), let them answer it in
the `$ID $TITLE` workspace, then `herdr agent wait "$AGENT" --until idle --timeout 300000`.
Any other error: show it and stop, and say the worktree is still there for the user to
decide on.

**Step 5. Brief the implementer.** Send this prompt with the values filled in, as one line:
```bash
herdr agent prompt "$AGENT" "You are the implementer for task $ID. Read .claude/skills/implement-task/references/implementer.md in full now and follow it to the end, including the references it tells you to load. Values: ID=$ID ROOT=$ROOT WT=$WT BRANCH=$BRANCH ORCH_PANE=$ORCH_PANE" \
  --wait --until working --until blocked --timeout 30000
```
- `working`: the brief was taken.
- `blocked`: it stopped at an approval prompt or question at once. Read it
  (`herdr agent read "$AGENT" --source recent-unwrapped --lines 40`) and tell the user
  what it is waiting for.
- `agent_prompt_stalled` or `timeout`: read the pane the same way. Resend only if the
  prompt is not on screen; a timeout does not prove it was lost.

**Step 6. Hand over to the user.** Report, short:
- The task id and title, `BRANCH`, `WT`, the herdr workspace `$ID $TITLE` and the agent
  `$AGENT`.
- The implementer now plans and implements. It asks its questions and the review in its
  own pane, which Herd marks as blocked: switch to that workspace to follow it, answer
  and review.
- It merges without asking only when it is confident the merge is safe: tests cover the
  change, every Evidence item is proved by a pass/fail check, and nothing is left open.
  Otherwise it asks for review.
- After Approve, or a merge without asking, it fast-forwards `main` and sends `/implement-task cleanup $ID <old-main>`
  to this session. If this session is gone, run that command in any Claude session in
  `ROOT`.
- Until then keep `ROOT` on `main` with no uncommitted changes to tracked files; the
  fast-forward needs both.

Then end the turn. Do not wait on the implementer or poll it.

## Procedure: cleanup (`cleanup <task-id> [old-main]`)

Sent by the implementer after it merged, or typed by the user. It derives everything from
the id, so it works in a fresh or cleared session.

1. In `ROOT`: `taskmd get <ID> --format json` gives `TITLE` and `SLUG`; set `WT`,
   `BRANCH` and `AGENT` as above.
2. Check it is safe to remove. Each must hold; otherwise report what is missing and stop:
   - the task's `status` is `completed`;
   - `git -C "$ROOT" merge-base --is-ancestor "$BRANCH" main` succeeds;
   - `git -C "$WT" status --short` prints nothing.
3. Let the implementer end its turn: `herdr agent wait "$AGENT" --timeout 120000`.
   `agent_not_found` means it has already exited; go on. If it returns `blocked`, read
   its pane, tell the user what it is waiting for and stop.
4. Find `WORKSPACE`: the `open_workspace_id` of the entry whose `path` is `WT` in
   `herdr worktree list --cwd "$ROOT"`. If no entry has one, report it and ask.
5. `cd "$ROOT"`, then `herdr worktree remove --workspace "$WORKSPACE"`. This closes the
   implementer's pane. If remove refuses because of untracked or modified files, show
   them and ask; never `--force` on your own.
6. `git -C "$ROOT" branch -d "$BRANCH"`. `-d` refuses an unmerged branch; never switch to
   `-D`.

Report the task id and title, `git log --oneline <old-main>..main` (without `old-main`,
`git log --oneline -10 main`), and that nothing was pushed. Offer to push only if the user
asks about it.
