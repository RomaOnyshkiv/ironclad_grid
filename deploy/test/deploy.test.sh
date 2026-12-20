#!/usr/bin/env bash
# Behavioural test for deploy/deploy.sh: a real local deploy into a temp folder
# (restart command stubbed), then the deployed copy is started and probed.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEPLOY="$ROOT/deploy/deploy.sh"
TMP="$(mktemp -d)"
SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}
pass() { echo "ok - $*"; }

cd "$ROOT"
[ -f packages/server/dist/main.js ] && [ -f packages/client/dist/index.html ] || npm run build >/dev/null

APP="$TMP/app"
mkdir -p "$APP/user_photo"
echo photo >"$APP/user_photo/Keep.png"
echo stale >"$APP/stale.txt"

export SKIP_BUILD=1 RESTART_CMD=true HEALTH_CHECK=0

DEPLOY_DIR="$APP" "$DEPLOY" >"$TMP/first.log" 2>&1 || {
  cat "$TMP/first.log"
  fail "first deploy failed"
}
[ -f "$APP/packages/server/dist/main.js" ] || fail "server build not deployed"
[ -f "$APP/packages/client/dist/index.html" ] || fail "client build not deployed"
[ -f "$APP/packages/server/dist/release.json" ] || fail "release.json not deployed"
[ -f "$APP/deploy/ironclad.service" ] || fail "service unit not deployed"
pass "build output deployed"

[ "$(cat "$APP/user_photo/Keep.png")" = photo ] || fail "user_photo was modified"
pass "user_photo preserved"
[ ! -e "$APP/stale.txt" ] || fail "stale file not removed"
pass "stale files removed"

[ -d "$APP/node_modules/ws" ] || fail "runtime dependency ws not installed"
[ ! -d "$APP/node_modules/typescript" ] || fail "dev dependencies were installed"
[ ! -d "$APP/node_modules/phaser" ] || fail "client-only dependency installed on the server"
pass "only server runtime dependencies installed"

DEPLOY_DIR="$APP" "$DEPLOY" >"$TMP/second.log" 2>&1 || fail "second deploy failed"
[ "$(cat "$APP/user_photo/Keep.png")" = photo ] || fail "user_photo changed on redeploy"
pass "redeploy keeps user_photo"

DRY="$TMP/dry"
DEPLOY_DIR="$DRY" "$DEPLOY" --dry-run >"$TMP/dry.log" 2>&1 || fail "dry run failed"
[ ! -e "$DRY" ] || fail "dry run created files"
grep -q '\[dry-run\] rsync' "$TMP/dry.log" || fail "dry run did not show the rsync step"
pass "dry run changes nothing"

set +e
"$DEPLOY" --bogus >/dev/null 2>&1
[ $? -eq 2 ] || fail "unknown argument not rejected"
DEPLOY_DIR=relative/path "$DEPLOY" >/dev/null 2>&1
[ $? -eq 2 ] || fail "relative DEPLOY_DIR not rejected"
DEPLOY_DIR=/ "$DEPLOY" >/dev/null 2>&1
[ $? -eq 2 ] || fail "DEPLOY_DIR=/ not rejected"
set -e
pass "bad arguments rejected"

PORT=8097
if curl -fs -o /dev/null "http://localhost:$PORT/health"; then fail "port $PORT is already in use"; fi
# Started directly (no subshell) so $! is the server itself and cleanup can stop it.
PORT=$PORT USER_PHOTO_DIR="$APP/user_photo" node "$APP/packages/server/dist/main.js" >"$TMP/server.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 20); do
  body="$(curl -fsS "http://localhost:$PORT/health" 2>/dev/null || true)"
  [ -n "$body" ] && break
  sleep 0.25
done
echo "$body" | grep -q '"status":"ok"' || {
  cat "$TMP/server.log"
  fail "deployed server did not answer /health"
}
page="$(curl -fsS "http://localhost:$PORT/")" || fail "client page request failed"
case "$page" in *'<title>Ironclad Grid</title>'*) ;; *) fail "client not served" ;; esac
curl -fs -o /dev/null "http://localhost:$PORT/user-photo/Keep" && fail "non-PNG photo was served"
pass "deployed copy runs: $body"

echo "all deploy tests passed"
