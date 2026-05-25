import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { NetworkError, RateLimitError } from '../../../src/core/errors.js';
import { withRetry } from '../../../src/infra/retry.js';

describe('withRetry', () => {
  it('returns value on first success', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    const result = await withRetry(fn);
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not retry non-retryable errors', async () => {
    const error = new NetworkError('fail');
    Object.defineProperty(error, 'retryable', { value: false });
    const fn = vi.fn().mockResolvedValueOnce(Promise.reject(error));

    await expect(withRetry(fn, { maxAttempts: 4, baseDelayMs: 0 })).rejects.toThrow('fail');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  describe('with fake timers', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries on retryable errors', async () => {
      let callCount = 0;
      const fn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount < 3) throw new NetworkError('connection refused');
        return 'ok';
      });

      const promise = withRetry(fn, { maxAttempts: 4, baseDelayMs: 10 });
      await vi.runAllTimersAsync();
      expect(await promise).toBe('ok');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('throws after maxAttempts is exhausted', async () => {
      let threw = false;
      const fn = vi.fn().mockImplementation(async () => {
        throw new NetworkError('always fails');
      });

      const promise = withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 }).catch(() => {
        threw = true;
      });

      await vi.runAllTimersAsync();
      await promise;
      expect(threw).toBe(true);
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('respects retryAfterMs from RateLimitError', async () => {
      let callCount = 0;
      const fn = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new RateLimitError('rate limited', 5000, 'binance');
        return 'ok';
      });

      const promise = withRetry(fn, { maxAttempts: 4, baseDelayMs: 10 });
      await vi.runAllTimersAsync();
      expect(await promise).toBe('ok');
      expect(fn).toHaveBeenCalledTimes(2);
    });
  });
});
