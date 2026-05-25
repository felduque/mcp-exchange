import { RateLimitError } from '../core/errors.js';
import type { ExchangeId } from '../core/types.js';

interface TokenBucket {
  tokens: number;
  lastRefill: number;
}

interface RateLimiterOptions {
  maxTokens: number;
  refillRatePerSecond: number;
}

/**
 * Token bucket rate limiter — one bucket per exchange.
 * Tokens refill continuously based on elapsed time.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, TokenBucket>();
  private readonly options: RateLimiterOptions;

  constructor(options: RateLimiterOptions) {
    this.options = options;
  }

  /** Consumes one token for the given exchange. Throws RateLimitError if exhausted. */
  consume(exchange: ExchangeId): void {
    const bucket = this.getOrCreateBucket(exchange);
    this.refill(bucket);

    if (bucket.tokens < 1) {
      const retryAfterMs = Math.ceil((1 - bucket.tokens) / this.options.refillRatePerSecond) * 1000;
      throw new RateLimitError(
        `Rate limit exceeded for exchange '${exchange}'. Retry after ${retryAfterMs}ms.`,
        retryAfterMs,
        exchange,
      );
    }

    bucket.tokens -= 1;
  }

  /** Returns remaining tokens for an exchange without consuming any. */
  available(exchange: ExchangeId): number {
    const bucket = this.getOrCreateBucket(exchange);
    this.refill(bucket);
    return Math.floor(bucket.tokens);
  }

  private getOrCreateBucket(exchange: string): TokenBucket {
    if (!this.buckets.has(exchange)) {
      this.buckets.set(exchange, {
        tokens: this.options.maxTokens,
        lastRefill: Date.now(),
      });
    }
    return this.buckets.get(exchange)!; // eslint-disable-line @typescript-eslint/no-non-null-assertion -- just set above
  }

  private refill(bucket: TokenBucket): void {
    const now = Date.now();
    const elapsed = (now - bucket.lastRefill) / 1000;
    bucket.tokens = Math.min(
      this.options.maxTokens,
      bucket.tokens + elapsed * this.options.refillRatePerSecond,
    );
    bucket.lastRefill = now;
  }
}
