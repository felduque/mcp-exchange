import { describe, it, expect, beforeEach } from 'vitest';

import { OrderLimitExceededError, SymbolNotAllowedError } from '../../../src/core/errors.js';
import { OrderGuard } from '../../../src/security/order.guard.js';
import type { CreateOrderParams } from '../../../src/core/types.js';

const baseParams: CreateOrderParams = {
  exchange: 'binance',
  symbol: 'BTC/USDT',
  side: 'buy',
  type: 'limit',
  amount: 0.001,
  price: 50_000,
};

describe('OrderGuard', () => {
  describe('symbol whitelist', () => {
    it('allows all symbols when allowedSymbols is empty', () => {
      const guard = new OrderGuard({ maxOrderSizeUsd: 0, maxDailyOrders: 0, allowedSymbols: [] });
      expect(() => guard.validate({ ...baseParams, symbol: 'DOGE/USDT' }, 10)).not.toThrow();
    });

    it('allows symbols in the whitelist', () => {
      const guard = new OrderGuard({
        maxOrderSizeUsd: 0,
        maxDailyOrders: 0,
        allowedSymbols: ['BTC/USDT', 'ETH/USDT'],
      });
      expect(() => guard.validate(baseParams, 50)).not.toThrow();
    });

    it('throws SymbolNotAllowedError for unlisted symbols', () => {
      const guard = new OrderGuard({
        maxOrderSizeUsd: 0,
        maxDailyOrders: 0,
        allowedSymbols: ['BTC/USDT'],
      });
      expect(() => guard.validate({ ...baseParams, symbol: 'DOGE/USDT' }, 10)).toThrow(
        SymbolNotAllowedError,
      );
    });
  });

  describe('max order size', () => {
    it('allows orders under the limit', () => {
      const guard = new OrderGuard({ maxOrderSizeUsd: 1000, maxDailyOrders: 0, allowedSymbols: [] });
      expect(() => guard.validate(baseParams, 999)).not.toThrow();
    });

    it('throws OrderLimitExceededError when over the limit', () => {
      const guard = new OrderGuard({ maxOrderSizeUsd: 1000, maxDailyOrders: 0, allowedSymbols: [] });
      expect(() => guard.validate(baseParams, 1001)).toThrow(OrderLimitExceededError);
    });

    it('allows any size when maxOrderSizeUsd is 0', () => {
      const guard = new OrderGuard({ maxOrderSizeUsd: 0, maxDailyOrders: 0, allowedSymbols: [] });
      expect(() => guard.validate(baseParams, 999_999)).not.toThrow();
    });
  });

  describe('daily order limit', () => {
    let guard: OrderGuard;

    beforeEach(() => {
      guard = new OrderGuard({ maxOrderSizeUsd: 0, maxDailyOrders: 3, allowedSymbols: [] });
    });

    it('allows orders within the daily limit', () => {
      guard.recordOrder('binance');
      guard.recordOrder('binance');
      expect(() => guard.validate(baseParams, 0)).not.toThrow();
    });

    it('throws when daily limit is reached', () => {
      guard.recordOrder('binance');
      guard.recordOrder('binance');
      guard.recordOrder('binance');
      expect(() => guard.validate(baseParams, 0)).toThrow(OrderLimitExceededError);
    });

    it('counts independently per exchange', () => {
      guard.recordOrder('binance');
      guard.recordOrder('binance');
      guard.recordOrder('binance');
      // kraken counter is separate
      expect(() => guard.validate({ ...baseParams, exchange: 'kraken' }, 0)).not.toThrow();
    });

    it('allows unlimited orders when maxDailyOrders is 0', () => {
      const unlimited = new OrderGuard({ maxOrderSizeUsd: 0, maxDailyOrders: 0, allowedSymbols: [] });
      for (let i = 0; i < 100; i++) unlimited.recordOrder('binance');
      expect(() => unlimited.validate(baseParams, 0)).not.toThrow();
    });
  });
});
