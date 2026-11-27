---
name: wait-for-job
description: "Waits for jobs for one owner: checks tasks/ every 3 minutes for a pending taskmd task whose owner is exactly the given name, commits that task's file, starts implement-task with that task's id, and once the implementer is briefed goes back to waiting for the next one, until told to stop. Invoked only directly with /wait-for-job <owner>."
argument-hint: "<owner>"
disable-model-invocation: true
---

# Wait for a job

Owner: `$ARGUMENTS`

Waits until the backlog holds a `pending` task whose `owner` field equals the owner
exactly, commits that task's file, then hands the task to the `implement-task` skill. As soon as `implement-task`
has started and briefed the implementer, it waits again for the next task. It keeps going
until the user asks it to stop or a step fails. Implementers it started keep running in
their own panes, so several tasks can be in progress at once.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Match the owner exactly and case-sensitively: the whole argument, spaces included, no trimming, no partial match. |
| MUST | Poll with the bundled script in one background Bash command. Never poll with repeated tool calls, `sleep` in the foreground, or a cron. |
| MUST | Keep at most one wait running. Before starting one, check that no earlier wait is still running. |
| MUST | Just before invoking `implement-task`, commit the found task's file if it has uncommitted changes: that one file only, as step 4 says. |
| MUST | Pass the found id to `implement-task` unchanged, and let that skill do every check and step. |
| NEVER | Change a task's status, owner or any other field while waiting. Committing the file as found is not a change. |

## Procedure

**Step 1. Check the argument.** If the owner above is empty, ask for an owner name and
stop. Usage: `/wait-for-job <owner>`.

**Step 2. Check the session can implement.** `implement-task` needs Herdr. If
`test "${HERDR_ENV:-}" = 1` fails, say this flow needs Herdr and stop, so the wait does
not end in a refusal hours later.

**Step 3. Start the wait.** From the main checkout (`ROOT`, `git rev-parse --show-toplevel`),
run the script with Bash, `run_in_background: true`. Quote the owner as one argument:
```bash
"$ROOT/.claude/skills/wait-for-job/scripts/wait-for-task.sh" "$ROOT" '<owner>'
```
It checks at once, then every 180 seconds, and exits only when it finds a task or
fails. It skips a task that already has a worktree in `ROOT/.worktrees/`, so it does not
pick up a task that was just started but is not yet marked in progress.

The first time, tell the user in one or two lines which owner you are waiting for, that
checks run every 3 minutes, that you will keep picking up tasks until they ask you to
stop. On later rounds one line is enough: which task was started and that you are waiting
for the next. Then end the turn. Do not read the output file while it runs.

**Step 4. When the background command exits**, you are re-invoked:
- Exit 0: its stdout is the task id. Say which task was found
  (`taskmd get <id> --format json` gives the title and `file_path`).
  Then commit the task's file, `tasks/<file_path>`, in `ROOT`:
  ```bash
  F="tasks/<file_path>"
  if [ "$(git -C "$ROOT" branch --show-current)" = main ] &&
     [ -n "$(git -C "$ROOT" status --porcelain -- "$F")" ]; then
    git -C "$ROOT" add -- "$F" &&
      git -C "$ROOT" commit -m "chore(tasks): commit <id> before implementing it" -- "$F"
  fi
  ```
  The worktree is checked out from the `main` commit, so an owner or status set only in
  the working tree would be missing from the implementer's copy, and the uncommitted file
  would block the implementer's fast-forward of `main`. The pathspec commits this file
  only and leaves any other staged or modified file alone. Nothing to commit, or `ROOT`
  not on `main` (implement-task's start-point check stops on that): go on without a
  commit. If `git add` or `git commit` fails, show the error, say the waiting has
  stopped, and stop.

  Then invoke the `implement-task` skill with the id as its argument and follow it.
  - If it reaches its step 6 (the implementer took the brief, or is blocked on a question
    in its own pane), give its hand-over report and go back to step 3. This new wait is
    not polling the implementer, so it does not break implement-task's "do not wait on
    the implementer" rule.
  - If it stops before the implementer is briefed (the task is no longer `pending`, a
    start-point check fails, or a herdr or git command fails), say that the waiting has
    stopped as well, and stop.
- Exit 3: taskmd or jq failed three checks in a row. Show the stderr lines and stop.
- Any other exit: show the output and stop.

**Cleanup while waiting.** An implementer that has merged sends
`/implement-task cleanup <ID> <old-main>` to this session. Run it as that skill says.
The wait keeps running in the background; do not start another.

**Stop waiting.** If the user asks to stop, stop the background command with `TaskStop`.
Confirm that no new task was started, list the tasks started during this run, and say
their implementers keep running and still send their cleanup here.
