# Review and merge

Load before step 4 of implementer.md. You are the implementer; you run the review in your
own pane and merge from `WT`.

## Before asking for review

All of these hold, or fix them first:

- `git -C "$WT" status --short` prints nothing.
- `npm run check` passed on the last commit.
- `taskmd verify <ID>` passed every `bash` check; each `assert` check and each Evidence
  item has its proof in hand (command output, test run, exported view, screenshot).
- The task's `## Tasks` boxes that are done are ticked; the worklog has the step entries.

## Merge without asking

Asking is the default. Skip the review question and go straight to Complete and merge
only when every condition below holds and you are confident the change is safe on `main`.
If any condition is in doubt, ask.

| Condition | Holds when |
| --- | --- |
| Tests cover the change | Automated tests added or changed on this branch exercise the new or changed behaviour, its edge cases and its failure paths, and would fail if the change were reverted. Checks that pass without touching the change do not count. |
| Evidence is automated | Every Evidence item holds, and its proof is a pass/fail command or test (`taskmd verify`, `npm run check`), not a screenshot, a rendered view or a judgement call. |
| Nothing is open | No deviation from the plan beyond implementation detail, no known limit or trade-off the Goal does not already accept, no follow-up the user should weigh before the merge. |
| Small blast radius | The branch changes no dependencies, no CI or build configuration, no release version, and not this skill's files; it removes no behaviour the task did not ask to remove. |
| Nobody asked to review | Neither the user nor the task asked for a review, and the user has not joined this one. After a Request changes or Chat round, ask until they pick Approve. |
| Main rebases cleanly | Run step 3 of Complete and merge now. It ends with no conflict outside `tasks/`, and the checks pass again if it changed anything. |

When all hold: show the review summary with item 6, add a "Self-approved" worklog entry
giving the same reasons (it goes into the complete commit), and go to Complete and merge.

## The review summary

Show this in your pane, short, then ask the question:

1. Task id and title, branch, and worktree path (the user can run the change there).
2. What changed, in three to six bullets, in terms of the Goal, not of files.
3. Evidence: each item with its result and proof. Say plainly if one does not hold.
4. Commits: `git log --oneline main..HEAD`, and `git diff --stat main...HEAD`.
5. Anything left open: deviations from the plan, follow-ups, known limits.
6. Only when merging without asking: "Merging without asking", with one line per
   condition saying why it holds.

Unless you are merging without asking, then AskUserQuestion, one question, three options:

| Option | Description to show |
| --- | --- |
| Approve | Mark the task completed, rebase onto main and fast-forward main. The orchestrator then removes this worktree. |
| Request changes | Say what to change; I implement it, commit, and ask for review again. |
| Chat about the implementation | Ask questions or discuss it before deciding. |

- **Request changes**: if the user did not say what to change, ask. Implement in `WT`
  with the usual commits and a "Review round" worklog entry, rerun the checks, show the
  summary again (what changed since the last round first), ask again.
- **Chat**: answer from the code and the commits; change nothing unless the user asks.
  When the discussion settles, ask the review question again.
- An answer typed through "Other" is read as one of the three; if it is unclear, ask.

## Complete and merge

Only after **Approve**, or when every condition under Merge without asking holds.
Everything runs from `WT`; `ROOT` is reached with `git -C`.

1. **Complete**: `taskmd set <ID> --done`, then `taskmd validate`, a "Completed" worklog
   entry, and commit `chore(tasks): complete <ID> <title>`.
2. **Check the main checkout**: `git -C "$ROOT" branch --show-current` is `main`, and
   `git -C "$ROOT" status --porcelain --untracked-files=no` prints nothing. Otherwise
   stop and tell the user what is in the way; do not stash or reset their work.
3. **Bring in main**: note the hash `git rev-parse main` prints as `OLD_MAIN` (step 6 of
   implementer.md sends it), then `git rebase main`. Main has a linear history; keep it
   that way.
   - Conflicts: read both sides, keep both intents, `git add`, `git rebase --continue`.
     Task files under `tasks/`: keep main's other tasks and this task's changes.
   - If a conflict needs a decision only the user can make, leave the rebase paused,
     show the conflict and ask.
   - If the rebase changed anything, rerun `npm run check` and `taskmd verify <ID>`;
     failures are fixed and committed on the branch before merging.
   - Merging without asking, a conflict outside `tasks/` or a failed check here ends it:
     fix it on the branch, `taskmd set <ID> --status in-progress`, commit, and ask the
     review question.
4. **Merge**: `git -C "$ROOT" merge --ff-only "$BRANCH"`. If it refuses, main moved
   again: repeat step 3. Then `git -C "$ROOT" rev-parse HEAD` must equal
   `git rev-parse HEAD`.

## Hand back, do not clean up

Removing the worktree would close your own pane mid-turn, so cleanup is the
orchestrator's: step 6 of implementer.md sends it `/implement-task cleanup <ID> <OLD_MAIN>`.
It checks the merge, removes the worktree with herdr and deletes the branch. Never run
`herdr worktree remove`, `git worktree remove` or `git branch -d` yourself.
