import { startApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const app = await startApp(config);
console.log(`Ironclad Grid server ${config.release} listening on :${app.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
