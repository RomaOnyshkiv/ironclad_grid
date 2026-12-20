# Player photos

Put a player's photo here as `<name>.png` to let them choose the **Photo** tank skin.

- The file name must match the name typed on the Join screen. `Roma` uses `Roma.png`. If there is no exact match, a case-insensitive one is used (`roma.png`).
- PNG only, up to 2 MB. Square photos look best: the image is center-cropped to a circle.
- Changes apply on the next join. No restart is needed.
- On the Raspberry Pi this folder lives at `${DEPLOY_DIR}/user_photo` (default `/opt/ironclad/user_photo`). Deploys never overwrite or delete it. Set `USER_PHOTO_DIR` to use a different folder.

**Privacy:** these photos are never committed to git. Only this README and `.gitkeep` are tracked. Anyone on the home network who knows a player's name can open that player's photo at `/user-photo/<name>`.
