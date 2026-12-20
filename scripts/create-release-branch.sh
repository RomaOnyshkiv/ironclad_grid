#!/usr/bin/env bash
# Creates the next release branch: release/R-{mm}-{dd}-{n}
#   n counts releases cut on that day, starting at 0 (R-12-19-0, R-12-19-1, ...).
#
#   scripts/create-release-branch.sh [--push] [--date MM-DD]
#
# The branch is cut from origin/main (or local main when there is no remote) without
# switching your checkout. Existing local and remote release branches are counted.
# It is pushed to origin only with --push.
set -euo pipefail

PUSH=0
DAY="$(date +%m-%d)"
while [ $# -gt 0 ]; do
  case "$1" in
    --push) PUSH=1 ;;
    --date)
      DAY="${2:-}"
      shift
      ;;
    -h | --help)
      sed -n '2,10p' "$0"
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
  shift
done

if ! printf '%s' "$DAY" | grep -Eq '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'; then
  echo "invalid --date '$DAY' (expected MM-DD)" >&2
  exit 2
fi

git rev-parse --git-dir >/dev/null 2>&1 || {
  echo "not inside a git repository" >&2
  exit 1
}

HAS_REMOTE=0
if git remote get-url origin >/dev/null 2>&1; then
  HAS_REMOTE=1
  git fetch --quiet --prune origin
fi

if [ "$PUSH" = 1 ] && [ "$HAS_REMOTE" != 1 ]; then
  echo "--push needs a remote named origin" >&2
  exit 1
fi

if [ "$HAS_REMOTE" = 1 ] && git rev-parse --verify --quiet refs/remotes/origin/main >/dev/null; then
  BASE=origin/main
elif git rev-parse --verify --quiet refs/heads/main >/dev/null; then
  BASE=main
else
  echo "no main branch to release from" >&2
  exit 1
fi

# Highest n already used today, across local and remote-tracking branches.
PREFIX="release/R-$DAY-"
max=-1
for ref in $(git for-each-ref --format='%(refname:short)' \
  "refs/heads/$PREFIX*" "refs/remotes/origin/$PREFIX*"); do
  n="${ref##*"$PREFIX"}"
  if printf '%s' "$n" | grep -Eq '^(0|[1-9][0-9]*)$' && [ "$n" -gt "$max" ]; then
    max="$n"
  fi
done
NAME="$PREFIX$((max + 1))"

if ! printf '%s' "$NAME" | grep -Eq '^release/R-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])-(0|[1-9][0-9]*)$'; then
  echo "internal error: generated invalid name $NAME" >&2
  exit 1
fi

git branch "$NAME" "$BASE"
echo "created $NAME from $BASE ($(git rev-parse --short "$NAME"))"

if [ "$PUSH" = 1 ]; then
  git push --quiet origin "refs/heads/$NAME:refs/heads/$NAME"
  echo "pushed $NAME to origin"
else
  echo "not pushed; to publish: git push origin $NAME"
fi
