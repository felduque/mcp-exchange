import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

import { Cache } from '../../../src/infra/cache.js';

describe('Cache', () => {
  let cache: Cache;

  beforeEach(() => {
    cache = new Cache(1000);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('set and get', () => {
    it('stores and retrieves a value', () => {
      cache.set('key', 'value');
      expect(cache.get('key')).toBe('value');
    });

    it('returns undefined for missing keys', () => {
      expect(cache.get('missing')).toBeUndefined();
    });

    it('expires entries after default TTL', () => {
      cache.set('key', 'value');
      vi.advanceTimersByTime(1001);
      expect(cache.get('key')).toBeUndefined();
    });

    it('uses custom TTL when provided', () => {
      cache.set('key', 'value', 500);
      vi.advanceTimersByTime(501);
      expect(cache.get('key')).toBeUndefined();
    });

    it('does not expire before TTL', () => {
      cache.set('key', 'value', 500);
      vi.advanceTimersByTime(499);
      expect(cache.get('key')).toBe('value');
    });
  });

  describe('delete', () => {
    it('removes a specific key', () => {
      cache.set('key', 'value');
      cache.delete('key');
      expect(cache.get('key')).toBeUndefined();
    });

    it('does nothing for missing keys', () => {
      expect(() => cache.delete('missing')).not.toThrow();
    });
  });

  describe('deleteByPrefix', () => {
    it('removes all keys with the given prefix', () => {
      cache.set('binance:ticker:BTC', 1);
      cache.set('binance:ticker:ETH', 2);
      cache.set('kraken:ticker:BTC', 3);
      cache.deleteByPrefix('binance:');
      expect(cache.get('binance:ticker:BTC')).toBeUndefined();
      expect(cache.get('binance:ticker:ETH')).toBeUndefined();
      expect(cache.get('kraken:ticker:BTC')).toBe(3);
    });
  });

  describe('has', () => {
    it('returns true for existing non-expired keys', () => {
      cache.set('key', 'value');
      expect(cache.has('key')).toBe(true);
    });

    it('returns false for expired keys', () => {
      cache.set('key', 'value');
      vi.advanceTimersByTime(1001);
      expect(cache.has('key')).toBe(false);
    });
  });

  describe('size', () => {
    it('counts only non-expired entries', () => {
      cache.set('a', 1, 500);
      cache.set('b', 2, 2000);
      vi.advanceTimersByTime(600);
      expect(cache.size()).toBe(1);
    });
  });

  describe('clear', () => {
    it('removes all entries', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.clear();
      expect(cache.size()).toBe(0);
    });
  });
});
