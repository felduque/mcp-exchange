import { describe, it, expect } from 'vitest';

import {
  AuthenticationError,
  ConfirmationExpiredError,
  ConfirmationInvalidError,
  ExchangeAlreadyRegisteredError,
  ExchangeNotFoundError,
  NetworkError,
  OrderLimitExceededError,
  RateLimitError,
  ReadOnlyModeError,
  SymbolNotAllowedError,
  SymbolNotFoundError,
  TestnetNotSupportedError,
  TimeoutError,
} from '../../../src/core/errors.js';

describe('Domain errors', () => {
  describe('RateLimitError', () => {
    it('sets retryable to true', () => {
      const error = new RateLimitError('rate limited', 5000, 'binance');
      expect(error.retryable).toBe(true);
    });

    it('exposes retryAfterMs', () => {
      const error = new RateLimitError('rate limited', 5000, 'binance');
      expect(error.retryAfterMs).toBe(5000);
    });

    it('sets exchange', () => {
      const error = new RateLimitError('rate limited', 5000, 'binance');
      expect(error.exchange).toBe('binance');
    });

    it('has code RATE_LIMIT', () => {
      expect(new RateLimitError('msg', 1000).code).toBe('RATE_LIMIT');
    });
  });

  describe('ReadOnlyModeError', () => {
    it('includes tool name in message', () => {
      const error = new ReadOnlyModeError('create_order');
      expect(error.message).toContain('create_order');
    });

    it('has code READ_ONLY_MODE', () => {
      expect(new ReadOnlyModeError('any_tool').code).toBe('READ_ONLY_MODE');
    });

    it('is not retryable', () => {
      expect(new ReadOnlyModeError('any_tool').retryable).toBe(false);
    });
  });

  describe('SymbolNotAllowedError', () => {
    it('includes symbol in message', () => {
      const error = new SymbolNotAllowedError('DOGE/USDT', ['BTC/USDT', 'ETH/USDT']);
      expect(error.message).toContain('DOGE/USDT');
    });

    it('stores symbol and allowedSymbols in context', () => {
      const error = new SymbolNotAllowedError('DOGE/USDT', ['BTC/USDT']);
      expect(error.context.symbol).toBe('DOGE/USDT');
      expect(error.context.allowedSymbols).toEqual(['BTC/USDT']);
    });
  });

  describe('ConfirmationExpiredError', () => {
    it('has code CONFIRMATION_EXPIRED', () => {
      expect(new ConfirmationExpiredError().code).toBe('CONFIRMATION_EXPIRED');
    });
  });

  describe('ConfirmationInvalidError', () => {
    it('includes reason in message', () => {
      const error = new ConfirmationInvalidError('token mismatch');
      expect(error.message).toContain('token mismatch');
    });
  });

  describe('ExchangeNotFoundError', () => {
    it('includes exchange id in message', () => {
      const error = new ExchangeNotFoundError('unknown_exchange');
      expect(error.message).toContain('unknown_exchange');
    });

    it('has code EXCHANGE_NOT_FOUND', () => {
      expect(new ExchangeNotFoundError('x').code).toBe('EXCHANGE_NOT_FOUND');
    });
  });

  describe('ExchangeAlreadyRegisteredError', () => {
    it('includes exchange id in message', () => {
      const error = new ExchangeAlreadyRegisteredError('binance');
      expect(error.message).toContain('binance');
    });
  });

  describe('retryable flag', () => {
    it.each([
      [new NetworkError('fail'), true],
      [new TimeoutError('timeout'), true],
      [new RateLimitError('rate', 1000), true],
      [new AuthenticationError('auth fail'), false],
      [new SymbolNotFoundError('not found'), false],
      [new TestnetNotSupportedError('not supported'), false],
      [new OrderLimitExceededError('too large'), false],
    ])('%s has retryable=%s', (error, expected) => {
      expect(error.retryable).toBe(expected);
    });
  });

  describe('error names', () => {
    it('sets name to constructor name', () => {
      expect(new NetworkError('fail').name).toBe('NetworkError');
      expect(new RateLimitError('fail', 1000).name).toBe('RateLimitError');
      expect(new ReadOnlyModeError('tool').name).toBe('ReadOnlyModeError');
    });
  });
});
