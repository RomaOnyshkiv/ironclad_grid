// Records the release name (set by Jenkins as RELEASE_NAME) next to the server build,
// so the systemd service reports it in /health without needing the env var at runtime.
import { writeFileSync } from 'node:fs';

const release = process.env.RELEASE_NAME ?? 'dev';
writeFileSync(new URL('../dist/release.json', import.meta.url), JSON.stringify({ release }) + '\n');
