import pino from 'pino';

import type { AppConfig } from './config.js';

/** Fields that must never appear in logs. */
const REDACTED_FIELDS = [
  'apiKey',
  'apiSecret',
  'secret',
  'password',
  'token',
  'authorization',
  'key',
];

export type Logger = pino.Logger;

export function createLogger(config: Pick<AppConfig, 'logLevel'>): Logger {
  // MCP uses stdout for JSON-RPC — all logs MUST go to stderr
  return pino(
    {
      level: config.logLevel,
      redact: {
        paths: REDACTED_FIELDS,
        censor: '[REDACTED]',
      },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: {
        level(label) {
          return { level: label };
        },
      },
    },
    process.stderr,
  );
}

let _logger: Logger | undefined;

export function getLogger(): Logger {
  if (!_logger) {
    _logger = pino({ level: 'info' }, process.stderr);
  }
  return _logger;
}

export function initLogger(config: Pick<AppConfig, 'logLevel'>): Logger {
  _logger = createLogger(config);
  return _logger;
}
