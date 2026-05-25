import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

import {
  ConfirmationExpiredError,
  ConfirmationInvalidError,
} from '../../../src/core/errors.js';
import {
  ConfirmationGuard,
  type DestructiveAction,
} from '../../../src/security/confirmation.guard.js';

const baseAction: DestructiveAction = {
  tool: 'create_order',
  exchange: 'binance',
  symbol: 'BTC/USDT',
  side: 'buy',
  amount: 0.001,
  estimatedUsd: 50,
};

describe('ConfirmationGuard', () => {
  describe('when disabled', () => {
    const guard = new ConfirmationGuard(false);

    it('always returns null (passes through)', () => {
      expect(guard.intercept(baseAction)).toBeNull();
    });

    it('ignores provided tokens', () => {
      expect(guard.intercept(baseAction, 'any-token')).toBeNull();
    });
  });

  describe('when enabled', () => {
    let guard: ConfirmationGuard;

    beforeEach(() => {
      vi.useFakeTimers();
      guard = new ConfirmationGuard(true);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('returns ConfirmationRequired on first call', () => {
      const result = guard.intercept(baseAction);
      expect(result).not.toBeNull();
      expect(result?.requiresConfirmation).toBe(true);
    });

    it('response contains a summary and token', () => {
      const result = guard.intercept(baseAction);
      expect(result?.summary).toContain('create_order');
      expect(result?.summary).toContain('binance');
      expect(result?.confirmationToken).toBeTruthy();
    });

    it('returns null when valid token is provided', () => {
      const challenge = guard.intercept(baseAction);
      const token = challenge!.confirmationToken;
      const result = guard.intercept(baseAction, token);
      expect(result).toBeNull();
    });

    it('invalidates token after use (single-use)', () => {
      const challenge = guard.intercept(baseAction);
      const token = challenge!.confirmationToken;
      guard.intercept(baseAction, token);
      expect(() => guard.intercept(baseAction, token)).toThrow(ConfirmationInvalidError);
    });

    it('throws ConfirmationExpiredError after 30 seconds', () => {
      const challenge = guard.intercept(baseAction);
      const token = challenge!.confirmationToken;
      vi.advanceTimersByTime(30_001);
      expect(() => guard.intercept(baseAction, token)).toThrow(ConfirmationExpiredError);
    });

    it('throws ConfirmationInvalidError for unknown token', () => {
      expect(() => guard.intercept(baseAction, 'unknown-token')).toThrow(ConfirmationInvalidError);
    });

    it('throws ConfirmationInvalidError when action does not match token', () => {
      const challenge = guard.intercept(baseAction);
      const token = challenge!.confirmationToken;
      const differentAction: DestructiveAction = { ...baseAction, exchange: 'kraken' };
      expect(() => guard.intercept(differentAction, token)).toThrow(ConfirmationInvalidError);
    });

    it('includes estimated USD in summary when provided', () => {
      const result = guard.intercept(baseAction);
      expect(result?.summary).toContain('50.00');
    });

    describe('pruneExpiredTokens', () => {
      it('removes expired tokens', () => {
        const challenge = guard.intercept(baseAction);
        const token = challenge!.confirmationToken;
        vi.advanceTimersByTime(30_001);
        guard.pruneExpiredTokens();
        expect(() => guard.intercept(baseAction, token)).toThrow(ConfirmationInvalidError);
      });
    });
  });
});
