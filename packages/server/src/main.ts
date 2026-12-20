import { startApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createLogger, parseLogLevel } from './log.ts';

const log = createLogger(parseLogLevel(process.env.LOG_LEVEL));
const config = loadConfig();
const app = await startApp(config, { log });
log.info(`Ironclad Grid server ${config.release} listening on :${app.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
