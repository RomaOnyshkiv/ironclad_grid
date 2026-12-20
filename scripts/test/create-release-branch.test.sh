#!/usr/bin/env bash
# Tests scripts/create-release-branch.sh against a throwaway repo and bare "remote".
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")/.." && pwd)/create-release-branch.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}
pass() { echo "ok - $*"; }
g() { git -c user.name=test -c user.email=test@example.invalid "$@"; }

git init --quiet --bare -b main "$TMP/remote.git"
g clone --quiet "$TMP/remote.git" "$TMP/work" 2>/dev/null
cd "$TMP/work"
g commit --quiet --allow-empty -m first
g push --quiet origin main

created() { "$SCRIPT" "$@" | sed -n 's/^created \([^ ]*\) .*/\1/p'; }

[ "$(created --date 12-19)" = release/R-12-19-0 ] || fail "first release of the day should be -0"
pass "first release of the day is -0"
[ "$(created --date 12-19)" = release/R-12-19-1 ] || fail "second release should be -1"
pass "numbers count up within a day"

g branch release/R-12-18-7 main
[ "$(created --date 12-18)" = release/R-12-18-8 ] || fail "other day's count wrong"
[ "$(created --date 12-20)" = release/R-12-20-0 ] || fail "new day should restart at -0"
pass "each day counts separately"

g branch release/R-12-21-junk main
[ "$(created --date 12-21)" = release/R-12-21-0 ] || fail "malformed names must be ignored"
pass "malformed branch names ignored"

# A release pushed from another clone is counted after the fetch.
g clone --quiet "$TMP/remote.git" "$TMP/other" 2>/dev/null
(cd "$TMP/other" && g push --quiet origin main:release/R-12-22-4)
[ "$(created --date 12-22)" = release/R-12-22-5 ] || fail "remote releases not counted"
pass "remote release branches counted"

# Branches are cut from origin/main even if local main is ahead.
g commit --quiet --allow-empty -m "local only"
name="$(created --date 12-23)"
[ "$(git rev-parse "$name")" = "$(git rev-parse origin/main)" ] || fail "not cut from origin/main"
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || fail "checkout was switched"
pass "cut from origin/main without switching the checkout"

git ls-remote --exit-code origin "refs/heads/$name" >/dev/null && fail "pushed without --push"
pushed="$("$SCRIPT" --date 12-24 --push | sed -n 's/^created \([^ ]*\) .*/\1/p')"
git ls-remote --exit-code origin "refs/heads/$pushed" >/dev/null || fail "--push did not push"
pass "pushes only with --push"

set +e
for bad in 13-01 00-10 12-32 1-5 abc ""; do
  "$SCRIPT" --date "$bad" >/dev/null 2>&1
  [ $? -eq 2 ] || fail "invalid date '$bad' accepted"
done
"$SCRIPT" --nope >/dev/null 2>&1
[ $? -eq 2 ] || fail "unknown argument accepted"
set -e
pass "invalid arguments rejected"

# Without a remote it uses local main.
git init --quiet -b main "$TMP/solo"
cd "$TMP/solo"
g commit --quiet --allow-empty -m solo
[ "$(created --date 01-02)" = release/R-01-02-0 ] || fail "no-remote mode failed"
set +e
"$SCRIPT" --date 01-02 --push >/dev/null 2>&1
[ $? -ne 0 ] || fail "--push without remote should fail"
set -e
git rev-parse --verify --quiet release/R-01-02-1 >/dev/null && fail "branch created before refusing --push"
pass "works without a remote; --push then refused"

echo "all release-branch tests passed"
