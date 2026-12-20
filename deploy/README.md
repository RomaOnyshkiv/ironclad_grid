# Deploying to the Raspberry Pi

Day-to-day deploys run from Jenkins: a green build of a `release/R-*` branch runs `npm run deploy` on the Pi. You can also deploy by hand from a dev machine with `PI_HOST=pi@<host> npm run deploy`.

The steps below are a **one-time setup on the Pi**, done by you as an admin. Nothing in this repository runs them.

## 1. Node.js 24 LTS

Install Node 24 for 64-bit Raspberry Pi OS (for example from NodeSource), then check with `node -v`.

## 2. Service user and install folder

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin ironclad
sudo mkdir -p /opt/ironclad/user_photo
# Jenkins (or your SSH user) writes the files; the service only reads them.
sudo chown -R jenkins:jenkins /opt/ironclad
sudo chmod -R a+rX /opt/ironclad
```

Put player photos in `/opt/ironclad/user_photo/<name>.png`. Deploys never touch that folder.

## 3. systemd service

```bash
sudo cp /opt/ironclad/deploy/ironclad.service /etc/systemd/system/   # after the first deploy
sudo systemctl daemon-reload
sudo systemctl enable --now ironclad
systemctl status ironclad
```

Optional overrides, such as a different port, go in `/etc/default/ironclad`:

```bash
PORT=8000
REJOIN_TIMEOUT=180
LOG_LEVEL=info
```

## 4. Let the deploying user restart the service (and nothing else)

`sudo visudo -f /etc/sudoers.d/ironclad`:

```
jenkins ALL=(root) NOPASSWD: /usr/bin/systemctl restart ironclad
```

## Deploy script reference

`deploy/deploy.sh [--dry-run]`:

| Variable                       | Default                           | Meaning                                                                           |
| ------------------------------ | --------------------------------- | --------------------------------------------------------------------------------- |
| `PI_HOST`                      | unset                             | unset installs locally (Jenkins on the Pi); `pi@host` deploys over SSH with rsync |
| `DEPLOY_DIR`                   | `/opt/ironclad`                   | install root                                                                      |
| `SKIP_BUILD`                   | `0`                               | `1` reuses the existing build (Jenkins builds in an earlier stage)                |
| `RESTART_CMD`                  | `sudo systemctl restart ironclad` | how the service is restarted                                                      |
| `HEALTH_CHECK` / `HEALTH_PORT` | `1` / `8000`                      | `/health` check after the restart                                                 |

Only the runtime files and the server's production dependencies are installed. `user_photo/` is never overwritten or deleted.

Logs: `journalctl -u ironclad -f`.
