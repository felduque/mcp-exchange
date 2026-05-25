import { RateLimitError } from '../core/errors.js';

import type { Logger } from './logger.js';

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  logger?: Logger;
}

const DEFAULT_MAX_ATTEMPTS = 4;
const DEFAULT_BASE_DELAY_MS = 1000;

/** Executes fn with exponential backoff. Respects retryAfterMs for RateLimitError. */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      const isLastAttempt = attempt === maxAttempts;
      const isRetryable =
        error instanceof Error &&
        'retryable' in error &&
        (error as { retryable: boolean }).retryable === true;

      if (!isRetryable || isLastAttempt) {
        throw error;
      }

      const delayMs =
        error instanceof RateLimitError
          ? error.retryAfterMs
          : baseDelayMs * Math.pow(2, attempt - 1);

      options.logger?.warn(
        { attempt, maxAttempts, delayMs, error: (error as Error).message },
        'Retrying after error',
      );

      await sleep(delayMs);
    }
  }

  throw lastError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
