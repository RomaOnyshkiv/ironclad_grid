#!/usr/bin/env bash
# Deploys a built Ironclad Grid to the Raspberry Pi and restarts the service.
#
#   deploy/deploy.sh [--dry-run]
#
# Modes:
#   PI_HOST unset   → install into DEPLOY_DIR on this machine (Jenkins running on the Pi)
#   PI_HOST=pi@host → rsync to that host over SSH, then install and restart there
#
# Environment:
#   DEPLOY_DIR     install root (default /opt/ironclad)
#   SERVICE        systemd unit name (default ironclad)
#   SKIP_BUILD=1   use the existing build (Jenkins builds in an earlier stage)
#   RESTART_CMD    restart command (default: sudo systemctl restart $SERVICE)
#   HEALTH_CHECK=0 skip the post-deploy /health check
#   HEALTH_PORT    port for the health check (default 8000)
#
# user_photo/ in DEPLOY_DIR is never overwritten or deleted.
set -euo pipefail

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h | --help)
      sed -n '2,18p' "$0"
      exit 0
      ;;
    *)
      echo "unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

DEPLOY_DIR="${DEPLOY_DIR:-/opt/ironclad}"
SERVICE="${SERVICE:-ironclad}"
PI_HOST="${PI_HOST:-}"
SKIP_BUILD="${SKIP_BUILD:-0}"
# Only the default restart command implies systemd; a custom one is trusted as given.
if [ -z "${RESTART_CMD:-}" ]; then
  RESTART_CMD="sudo systemctl restart $SERVICE"
  USES_SYSTEMD=1
else
  USES_SYSTEMD=0
fi
HEALTH_CHECK="${HEALTH_CHECK:-1}"
HEALTH_PORT="${HEALTH_PORT:-8000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

systemd_unit_installed() {
  systemctl list-unit-files "$SERVICE.service" --no-legend 2>/dev/null | grep -q "^$SERVICE.service"
}

log() { printf '[deploy] %s\n' "$*"; }

# Runs a command, or only prints it in --dry-run mode.
run() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '[dry-run] %s\n' "$*"
  else
    "$@"
  fi
}

case "$DEPLOY_DIR" in
  /*) ;;
  *)
    echo "DEPLOY_DIR must be an absolute path: $DEPLOY_DIR" >&2
    exit 2
    ;;
esac
if [ "$DEPLOY_DIR" = "/" ]; then
  echo "refusing to deploy into /" >&2
  exit 2
fi

# ---- 1. Build ------------------------------------------------------------------------
cd "$ROOT"
if [ "$SKIP_BUILD" != 1 ]; then
  log "building (release: ${RELEASE_NAME:-dev})"
  run npm run build
fi
for required in packages/shared/dist packages/server/dist/main.js packages/client/dist/index.html; do
  if [ "$DRY_RUN" != 1 ] && [ ! -e "$required" ]; then
    echo "missing build output: $required (run npm run build)" >&2
    exit 1
  fi
done

# ---- 2. Stage only what the server needs at runtime ------------------------------------
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
# mktemp -d creates the folder 0700, and rsync -a copies the source folder's mode onto
# DEPLOY_DIR. The service runs as a different user, so it must be able to enter it.
chmod 755 "$STAGE"
log "staging into $STAGE"
for pkg in shared server client; do
  mkdir -p "$STAGE/packages/$pkg"
  cp "packages/$pkg/package.json" "$STAGE/packages/$pkg/"
  if [ -d "packages/$pkg/dist" ]; then cp -R "packages/$pkg/dist" "$STAGE/packages/$pkg/"; fi
done
cp package.json package-lock.json "$STAGE/"
mkdir -p "$STAGE/deploy"
cp deploy/ironclad.service "$STAGE/deploy/"

# Runtime dependencies only (ws for the server; workspace links for shared).
INSTALL="npm ci --omit=dev --workspace @ironclad/server --no-audit --no-fund"
RSYNC_EXCLUDES=(--exclude 'user_photo/' --exclude 'node_modules/')

# ---- 3. Install ---------------------------------------------------------------------
if [ -z "$PI_HOST" ]; then
  log "installing locally into $DEPLOY_DIR"
  run mkdir -p "$DEPLOY_DIR/user_photo"
  run rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$STAGE/" "$DEPLOY_DIR/"
  run bash -c "cd '$DEPLOY_DIR' && $INSTALL"
  if [ "$USES_SYSTEMD" = 1 ] && [ "$DRY_RUN" != 1 ] && ! systemd_unit_installed; then
    cat >&2 <<HELP
The $SERVICE systemd unit is not installed, so the game cannot be (re)started.
The files are deployed. Finish the one-time setup on this machine as an admin
(see deploy/README.md), then re-run the build:

  id ironclad || sudo useradd --system --no-create-home --shell /usr/sbin/nologin ironclad
  sudo cp $DEPLOY_DIR/deploy/ironclad.service /etc/systemd/system/$SERVICE.service
  sudo systemctl daemon-reload
  sudo systemctl enable --now $SERVICE
HELP
    exit 1
  fi
  log "restarting: $RESTART_CMD"
  run bash -c "$RESTART_CMD"
else
  log "installing on $PI_HOST:$DEPLOY_DIR"
  run ssh "$PI_HOST" "mkdir -p '$DEPLOY_DIR/user_photo'"
  run rsync -az --delete "${RSYNC_EXCLUDES[@]}" "$STAGE/" "$PI_HOST:$DEPLOY_DIR/"
  run ssh "$PI_HOST" "cd '$DEPLOY_DIR' && $INSTALL && $RESTART_CMD"
fi

# ---- 4. Verify ----------------------------------------------------------------------
if [ "$HEALTH_CHECK" = 1 ] && [ "$DRY_RUN" != 1 ]; then
  url="http://localhost:$HEALTH_PORT/health"
  log "checking $url"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if [ -z "$PI_HOST" ]; then
      body="$(curl -fsS "$url" 2>/dev/null || true)"
    else
      body="$(ssh "$PI_HOST" "curl -fsS '$url'" 2>/dev/null || true)"
    fi
    if [ -n "$body" ]; then
      log "healthy: $body"
      exit 0
    fi
    sleep 1
  done
  echo "health check failed: $url did not answer" >&2
  exit 1
fi
log "done"
