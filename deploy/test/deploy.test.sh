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

# The service runs as another user: the tree must be enterable and readable by others.
[ -n "$(find "$APP" -maxdepth 0 -perm -o=rx)" ] || fail "DEPLOY_DIR is not accessible to other users: $(ls -ld "$APP")"
unreadable="$(find "$APP" -path "$APP/node_modules" -prune -o ! -perm -o=r -print | head -5)"
[ -z "$unreadable" ] || fail "files not readable by other users: $unreadable"
dirs_closed="$(find "$APP" -path "$APP/node_modules" -prune -o -type d ! -perm -o=x -print | head -5)"
[ -z "$dirs_closed" ] || fail "folders not enterable by other users: $dirs_closed"
pass "deployed tree readable by the service user"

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

# Missing systemd unit: fails with setup instructions instead of a bare systemctl error.
FAKEBIN="$TMP/fakebin"
mkdir -p "$FAKEBIN"
printf '#!/bin/sh\nexit 0\n' >"$FAKEBIN/systemctl" # list-unit-files: prints nothing
printf '#!/bin/sh\necho "sudo must not be reached" >&2; exit 99\n' >"$FAKEBIN/sudo"
chmod +x "$FAKEBIN/systemctl" "$FAKEBIN/sudo"
set +e
env -u RESTART_CMD PATH="$FAKEBIN:$PATH" DEPLOY_DIR="$APP" "$DEPLOY" >"$TMP/nounit.log" 2>&1
code=$?
set -e
[ $code -eq 1 ] || fail "missing unit should fail with exit 1 (got $code)"
grep -q 'systemd unit is not installed' "$TMP/nounit.log" || fail "no setup help shown"
grep -q 'sudo must not be reached' "$TMP/nounit.log" && fail "tried to restart a missing unit"
pass "missing systemd unit explained, restart not attempted"

# Installed unit: the default restart command runs.
printf '#!/bin/sh\necho "ironclad.service enabled enabled"\n' >"$FAKEBIN/systemctl"
printf '#!/bin/sh\necho "restart called: $*" >"%s/restart.log"\n' "$TMP" >"$FAKEBIN/sudo"
env -u RESTART_CMD PATH="$FAKEBIN:$PATH" DEPLOY_DIR="$APP" "$DEPLOY" >"$TMP/withunit.log" 2>&1 ||
  fail "deploy with an installed unit failed"
grep -q 'restart called: systemctl restart ironclad' "$TMP/restart.log" || fail "service not restarted"
pass "installed unit is restarted"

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
