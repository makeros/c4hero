#!/usr/bin/env bash
# Copy every git-ignored file and directory of the main checkout into a new worktree:
# node_modules, build output, .env files, local .claude state. `git worktree add` (and
# herdr worktree create) check out tracked files only.
#
# Usage: copy-ignored.sh <main-checkout> <worktree>
# Skips .worktrees/ and anything that contains the worktree itself. Uses copy-on-write
# clones (cp -c) on APFS, so node_modules copies instantly and takes no extra space.
set -euo pipefail

src=${1:?usage: copy-ignored.sh <main-checkout> <worktree>}
dst=${2:?usage: copy-ignored.sh <main-checkout> <worktree>}
src=$(cd "$src" && pwd -P)
dst=$(cd "$dst" && pwd -P)

clone() { cp -Rc "$1" "$2" 2>/dev/null || cp -R "$1" "$2"; }

count=0
while IFS= read -r -d '' entry; do
  path=${entry%/}
  case "$path" in .worktrees | .worktrees/*) continue ;; esac
  case "$dst/" in "$src/$path"/*) continue ;; esac   # never copy a parent of the worktree
  [ -e "$dst/$path" ] && continue                     # keep what the checkout already has
  mkdir -p "$dst/$(dirname "$path")"
  clone "$src/$path" "$dst/$path"
  echo "copied $path"
  count=$((count + 1))
done < <(git -C "$src" ls-files --others --ignored --exclude-standard --directory -z)

echo "copied $count ignored entr$([ "$count" = 1 ] && echo y || echo ies) into $dst"
