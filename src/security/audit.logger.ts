import type { Logger } from '../infra/logger.js';

export interface AuditEntry {
  timestamp: string;
  tool: string;
  exchange: string;
  mode: 'testnet' | 'live';
  params: Record<string, unknown>;
  result: Record<string, unknown>;
}

/**
 * Records destructive actions for auditing.
 * Never logs API keys, secrets, or confirmation tokens.
 */
export class AuditLogger {
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  log(entry: AuditEntry): void {
    this.logger.info(
      {
        audit: true,
        timestamp: entry.timestamp,
        tool: entry.tool,
        exchange: entry.exchange,
        mode: entry.mode,
        params: this.sanitize(entry.params),
        result: this.sanitize(entry.result),
      },
      `AUDIT: ${entry.tool} on ${entry.exchange} [${entry.mode}]`,
    );
  }

  /** Strips sensitive fields before logging. */
  private sanitize(data: Record<string, unknown>): Record<string, unknown> {
    const SENSITIVE_KEYS = new Set([
      'apiKey', 'apiSecret', 'secret', 'password',
      'token', 'confirmationToken', 'authorization',
    ]);

    return Object.fromEntries(
      Object.entries(data).filter(([key]) => !SENSITIVE_KEYS.has(key)),
    );
  }
}
