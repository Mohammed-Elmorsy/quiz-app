export type LogContext = Record<string, unknown>;

export interface Logger {
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

type Level = 'INFO' | 'WARN' | 'ERROR';

function write(level: Level, message: string, context?: LogContext): void {
  const line = `${new Date().toISOString()} ${level} ${message}`;
  const args = context === undefined ? [line] : [line, context];
  if (level === 'ERROR') console.error(...args);
  else if (level === 'WARN') console.warn(...args);
  else console.info(...args);
}

export const consoleLogger: Logger = {
  info: (message, context) => {
    write('INFO', message, context);
  },
  warn: (message, context) => {
    write('WARN', message, context);
  },
  error: (message, context) => {
    write('ERROR', message, context);
  },
};

export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
