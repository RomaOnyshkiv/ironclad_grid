/** Minimal leveled logger. Never pass player secrets or raw client messages to it. */
const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 } as const;
export type LogLevel = keyof typeof LEVELS;

export interface Logger {
  error(message: string): void;
  warn(message: string): void;
  info(message: string): void;
  debug(message: string): void;
}

export function parseLogLevel(raw: string | undefined): LogLevel {
  return raw !== undefined && raw in LEVELS ? (raw as LogLevel) : 'info';
}

export function createLogger(level: LogLevel): Logger {
  const at = (l: Exclude<LogLevel, 'silent'>) => (message: string) => {
    if (LEVELS[level] >= LEVELS[l]) {
      const line = `${new Date().toISOString()} ${l.toUpperCase()} ${message}`;
      (l === 'error' || l === 'warn' ? console.error : console.log)(line);
    }
  };
  return { error: at('error'), warn: at('warn'), info: at('info'), debug: at('debug') };
}

export const silentLogger: Logger = createLogger('silent');
