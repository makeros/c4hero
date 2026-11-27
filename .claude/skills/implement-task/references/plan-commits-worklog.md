# Plan, commits and worklog

Load before step 2 of implementer.md. You are the implementer, working in `WT`.

## The implementation plan

Append it to the task file as the last section, after `## Notes`. Ground every line in
files you read; mark a guess as a guess.

```markdown
## Implementation Plan

**Approach.** Two to four sentences: what changes and why this way, and the alternative
you rejected.

**Steps.**
1. <What changes> — `path/to/file.ts`, `path/to/other.ts`. Check: `<command>` or
   what to look at.
2. ...

**Evidence mapping.** Each Evidence item and `verify` entry, and the step that makes it
hold.

**Risks.** What could make this harder than it looks, and what you will do if it does.
```

- Steps follow the order you will commit in; each one should be a commit or two.
- Keep the task's `## Tasks` checklist as the progress tracker. If the plan shows a
  missing or wrong item, change the checklist in the same commit as the plan.
- If the plan shows the Goal cannot be reached as written, or the work is several times
  bigger than the task's `effort`, stop and ask the user (AskUserQuestion, in your pane)
  before implementing.

## Commits

Commit in `WT` on the task branch, at each step that leaves the code working: a passing
test, a finished command, a rebuilt bundle. Do not wait until the end.

- Conventional commits, as in the repo history: `feat:`, `fix:`, `docs:`, `build:`,
  `test:`, `chore:`; a scope only where the history uses one (`chore(tasks): ...`).
  Imperative, lower case after the colon, no trailing period.
- The body says what changed and why, wrapped at ~72 characters. End it with the
  attribution trailer the session asks for.
- Put a task's file changes (ticked boxes, worklog) in the commit of the work they
  describe. A commit that only touches the task is `chore(tasks): ...`.
- If the change touches `src/cli` or anything bundled into the plugin, run
  `npm run build:plugin` and commit the rebuilt bundle (`build: rebuild the plugin ...`).
- Never commit secrets or the ignored files the copy script brought in; `git status`
  must not show them (they are ignored), so never `git add -f`.

## Worklog

Entries go through `taskmd worklog <ID> --add "<text>"` from `WT`; the file is
`tasks/.worklogs/<ID>.md` and is committed with the work. Write one when:

| Moment | Entry says |
| --- | --- |
| Start | Worktree path and branch |
| Plan committed | The approach in one sentence |
| A decision | What you chose, the alternative, why |
| Deviation from the plan | What changed and why |
| Blocker or surprise | What happened, how you got past it or what is needed |
| Step finished | What now works and the check that showed it |
| Review round | What the user asked for, and what changed |
| Completed | Approved by the user; rebasing onto main and fast-forwarding it next |

One to three sentences each, facts only. Not every commit needs an entry; every decision
does.
