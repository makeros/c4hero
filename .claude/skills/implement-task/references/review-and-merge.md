# Review and merge

Load before step 6 of implement-task.

## Before asking for review

All of these hold, or fix them first:

- `git -C "$WT" status --short` prints nothing.
- `npm run check` passed on the last commit.
- `taskmd verify <ID>` passed every `bash` check; each `assert` check and each Evidence
  item has its proof in hand (command output, test run, exported view, screenshot).
- The task's `## Tasks` boxes that are done are ticked; the worklog has the step entries.

## The review summary

Show this in chat, short, then ask the question:

1. Task id and title, branch, worktree path and herdr workspace label (the user can open
   it in Herd to try the change).
2. What changed, in three to six bullets, in terms of the Goal, not of files.
3. Evidence: each item with its result and proof. Say plainly if one does not hold.
4. Commits: `git log --oneline main..HEAD`, and `git diff --stat main...HEAD`.
5. Anything left open: deviations from the plan, follow-ups, known limits.

Then AskUserQuestion, one question, three options:

| Option | Description to show |
| --- | --- |
| Approve | Mark the task completed, rebase onto main, fast-forward main and remove the worktree. |
| Request changes | Say what to change; I implement it, commit, and ask for review again. |
| Chat about the implementation | Ask questions or discuss it before deciding. |

- **Request changes**: if the user did not say what to change, ask. Implement in `WT`
  with the usual commits and a "Review round" worklog entry, rerun the checks, show the
  summary again (what changed since the last round first), ask again.
- **Chat**: answer from the code and the commits; change nothing unless the user asks.
  When the discussion settles, ask the review question again.
- An answer typed through "Other" is read as one of the three; if it is unclear, ask.

## Complete and merge

Only after **Approve**.

1. **Complete** (in `WT`): `taskmd set <ID> --done`, then `taskmd validate`, a
   "Completed" worklog entry, and commit `chore(tasks): complete <ID> <title>`.
2. **Check the main checkout** (in `ROOT`): on `main`, and
   `git -C "$ROOT" status --porcelain --untracked-files=no` prints nothing. Otherwise
   stop and tell the user what is in the way; do not stash or reset their work.
3. **Bring in main** (in `WT`): note `OLD_MAIN=$(git rev-parse main)`, then
   `git rebase main`. Main has a linear history; keep it that way.
   - Conflicts: read both sides, keep both intents, `git add`, `git rebase --continue`.
     Task files under `tasks/`: keep main's other tasks and this task's changes.
   - If a conflict needs a decision only the user can make, leave the rebase paused,
     show the conflict and ask.
   - If the rebase changed anything, rerun `npm run check` and `taskmd verify <ID>`;
     failures are fixed and committed on the branch before merging.
4. **Merge** (in `ROOT`): `git merge --ff-only "$BRANCH"`. If it refuses, main moved
   again: repeat step 3.

## Clean up

1. `cd "$ROOT"` first; the worktree directory is about to disappear.
2. `herdr worktree remove --workspace "$WORKSPACE"`. If the id was lost, find it with
   `herdr worktree list --cwd "$ROOT"` (the entry whose `path` is `WT`). If remove
   refuses because of untracked or modified files, show them and ask; never `--force`
   on your own.
3. `git branch -d "$BRANCH"`. `-d` refuses an unmerged branch, which means step 4 did
   not happen; never switch to `-D`.
4. `taskmd get <ID>` shows `completed` from `ROOT`.

Report the task id and title, `git log --oneline $OLD_MAIN..main`, and that nothing was
pushed. Offer to push only if the user asks about it.
