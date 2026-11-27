---
name: wait-for-job
description: "Waits for a job for one owner: checks tasks/ every 3 minutes for a pending taskmd task whose owner is exactly the given name, then starts implement-task with that task's id. Invoked only directly with /wait-for-job <owner>."
argument-hint: "<owner>"
disable-model-invocation: true
---

# Wait for a job

Owner: `$ARGUMENTS`

Waits until the backlog holds a `pending` task whose `owner` field equals the owner
exactly, then hands that task to the `implement-task` skill. One job per run: after
`implement-task` starts, this skill is done.

## Rules

| Severity | Rule |
| --- | --- |
| MUST | Match the owner exactly and case-sensitively: the whole argument, spaces included, no trimming, no partial match. |
| MUST | Poll with the bundled script in one background Bash command. Never poll with repeated tool calls, `sleep` in the foreground, or a cron. |
| MUST | Pass the found id to `implement-task` unchanged, and let that skill do every check and step. |
| NEVER | Change a task's status, owner or any other field while waiting. |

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
fails. Tell the user, in one or two lines, which owner you are waiting for, that checks
run every 3 minutes, and that they can ask you to stop waiting. Then end the turn.
Do not read the output file while it runs.

**Step 4. When the background command exits**, you are re-invoked:
- Exit 0: its stdout is the task id. Say which task was found
  (`taskmd get <id>` gives the title), then invoke the `implement-task` skill with the
  id as its argument and follow it.
- Exit 3: taskmd or jq failed three checks in a row. Show the stderr lines and stop.
- Any other exit: show the output and stop.

**Stop waiting.** If the user asks to stop, stop the background command with `TaskStop`
and confirm that no task was started.
