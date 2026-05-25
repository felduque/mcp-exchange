import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ExchangeAlreadyRegisteredError, ExchangeNotFoundError } from '../../../src/core/errors.js';
import { ExchangeRegistry } from '../../../src/core/exchange.registry.js';
import type { IExchangeAdapter } from '../../../src/core/interfaces/exchange.interface.js';
import type { ExchangeInfo, ExchangeMode } from '../../../src/core/types.js';

function makeAdapter(id: string, mode: ExchangeMode = 'testnet'): IExchangeAdapter {
  return {
    id,
    mode,
    getInfo: vi.fn<[], ExchangeInfo>().mockReturnValue({
      id: id as ExchangeInfo['id'],
      name: id,
      mode,
      enabled: true,
      features: { spot: true, futures: false, webSocket: false, orderHistory: true },
    }),
    getEndpoints: vi.fn().mockReturnValue({ rest: 'http://test', ws: 'ws://test' }),
    ping: vi.fn().mockResolvedValue(undefined),
    getTicker: vi.fn(),
    getOrderBook: vi.fn(),
    getOHLCV: vi.fn(),
    getSymbols: vi.fn(),
    getBalances: vi.fn(),
    getPositions: vi.fn(),
    createOrder: vi.fn(),
    cancelOrder: vi.fn(),
    getOpenOrders: vi.fn(),
    getOrderHistory: vi.fn(),
    getOrder: vi.fn(),
  };
}

describe('ExchangeRegistry', () => {
  let registry: ExchangeRegistry;

  beforeEach(() => {
    registry = new ExchangeRegistry();
  });

  describe('register', () => {
    it('registers an adapter successfully', () => {
      const adapter = makeAdapter('binance');
      registry.register(adapter);
      expect(registry.has('binance')).toBe(true);
    });

    it('throws ExchangeAlreadyRegisteredError on duplicate registration', () => {
      const adapter = makeAdapter('binance');
      registry.register(adapter);
      expect(() => registry.register(adapter)).toThrow(ExchangeAlreadyRegisteredError);
    });

    it('throws with correct exchange id in error', () => {
      const adapter = makeAdapter('binance');
      registry.register(adapter);
      expect(() => registry.register(adapter)).toThrow("Exchange 'binance' is already registered.");
    });
  });

  describe('get', () => {
    it('returns the registered adapter', () => {
      const adapter = makeAdapter('binance');
      registry.register(adapter);
      expect(registry.get('binance')).toBe(adapter);
    });

    it('throws ExchangeNotFoundError for unknown id', () => {
      expect(() => registry.get('unknown')).toThrow(ExchangeNotFoundError);
    });

    it('throws with correct exchange id in error', () => {
      expect(() => registry.get('kraken')).toThrow("Exchange 'kraken' is not registered or not enabled.");
    });
  });

  describe('getAll', () => {
    it('returns empty array when no adapters registered', () => {
      expect(registry.getAll()).toEqual([]);
    });

    it('returns all registered adapters', () => {
      const binance = makeAdapter('binance');
      const kraken = makeAdapter('kraken');
      registry.register(binance);
      registry.register(kraken);
      expect(registry.getAll()).toHaveLength(2);
      expect(registry.getAll()).toContain(binance);
      expect(registry.getAll()).toContain(kraken);
    });
  });

  describe('listIds', () => {
    it('returns empty array when no adapters registered', () => {
      expect(registry.listIds()).toEqual([]);
    });

    it('returns ids of all registered adapters', () => {
      registry.register(makeAdapter('binance'));
      registry.register(makeAdapter('kraken'));
      expect(registry.listIds()).toEqual(expect.arrayContaining(['binance', 'kraken']));
    });
  });

  describe('has', () => {
    it('returns true for registered adapter', () => {
      registry.register(makeAdapter('binance'));
      expect(registry.has('binance')).toBe(true);
    });

    it('returns false for unregistered adapter', () => {
      expect(registry.has('binance')).toBe(false);
    });
  });

  describe('size', () => {
    it('returns 0 when empty', () => {
      expect(registry.size()).toBe(0);
    });

    it('returns correct count after registrations', () => {
      registry.register(makeAdapter('binance'));
      registry.register(makeAdapter('kraken'));
      expect(registry.size()).toBe(2);
    });
  });
});
