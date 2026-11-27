#!/usr/bin/env bash
# Waits for a pending task owned by OWNER in the taskmd backlog under ROOT.
# Checks at once, then every INTERVAL seconds (default 180). When a pending task whose
# `owner` equals OWNER exactly (case-sensitive) exists, prints its id and exits 0.
# Several matches: the highest priority wins, then the lowest id. A task that already has
# a worktree at ROOT/.worktrees/<slug> is skipped: implement-task created it for a run
# that is under way (the implementer may not have set the task in progress yet), or a
# failed run left it behind, and implement-task refuses to start such a task.
#
# Usage: wait-for-task.sh <root> <owner> [interval-seconds]
# Exit:  0 found (stdout: the task id)
#        2 bad usage
#        3 taskmd or jq failed 3 checks in a row (details on stderr)
set -u

usage() { echo "usage: wait-for-task.sh <root> <owner> [interval-seconds]" >&2; exit 2; }

root=${1:-}
owner=${2:-}
interval=${3:-180}
[ -n "$root" ] && [ -n "$owner" ] || usage
cd "$root" || usage

failures=0
while :; do
  ids=
  # Filter the owner in jq, not with `--filter owner=...`: taskmd treats `none` and `any`
  # as sentinels there. A task in progress in a sibling worktree has effective_status
  # in-progress and is skipped. Rank in jq too: `--sort priority` puts unset priorities
  # first; this follows `taskmd next --strict-priority` (critical > high > medium > low/unset).
  if out=$(taskmd list --status pending --format json 2>&1) &&
    ids=$(jq -r --arg o "$owner" '
      {"critical": 0, "high": 1, "medium": 2} as $rank
      | [.[] | select(.owner == $o and (.effective_status // .status) == "pending")]
      | sort_by([($rank[.priority // ""] // 3), .id])
      | .[] | "\(.id)\t\(.file_path)"' <<<"$out" 2>&1); then
    failures=0
    while IFS=$'\t' read -r id file; do
      [ -n "$id" ] || continue
      [ -e "$root/.worktrees/${file%.md}" ] && continue
      echo "$id"
      exit 0
    done <<<"$ids"
  else
    failures=$((failures + 1))
    echo "$(date '+%H:%M:%S') check failed ($failures/3): ${ids:-$out}" >&2
    if [ "$failures" -ge 3 ]; then exit 3; fi
  fi
  sleep "$interval"
done
