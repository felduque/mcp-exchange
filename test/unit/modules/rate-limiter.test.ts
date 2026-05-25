import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

import { RateLimitError } from '../../../src/core/errors.js';
import { RateLimiter } from '../../../src/infra/rate-limiter.js';

describe('RateLimiter', () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    vi.useFakeTimers();
    limiter = new RateLimiter({ maxTokens: 3, refillRatePerSecond: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests within the limit', () => {
    expect(() => limiter.consume('binance')).not.toThrow();
    expect(() => limiter.consume('binance')).not.toThrow();
    expect(() => limiter.consume('binance')).not.toThrow();
  });

  it('throws RateLimitError when tokens exhausted', () => {
    limiter.consume('binance');
    limiter.consume('binance');
    limiter.consume('binance');
    expect(() => limiter.consume('binance')).toThrow(RateLimitError);
  });

  it('refills tokens over time', () => {
    limiter.consume('binance');
    limiter.consume('binance');
    limiter.consume('binance');
    vi.advanceTimersByTime(1000);
    expect(() => limiter.consume('binance')).not.toThrow();
  });

  it('keeps exchanges isolated', () => {
    limiter.consume('binance');
    limiter.consume('binance');
    limiter.consume('binance');
    // kraken bucket is untouched
    expect(() => limiter.consume('kraken')).not.toThrow();
  });

  it('includes retryAfterMs in the error', () => {
    limiter.consume('binance');
    limiter.consume('binance');
    limiter.consume('binance');
    try {
      limiter.consume('binance');
      expect.fail('Should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitError);
      expect((e as RateLimitError).retryAfterMs).toBeGreaterThan(0);
    }
  });

  it('available returns remaining token count', () => {
    limiter.consume('binance');
    expect(limiter.available('binance')).toBe(2);
  });
});
