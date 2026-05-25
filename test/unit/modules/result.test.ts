import { describe, it, expect } from 'vitest';

import { err, isErr, isOk, ok, unwrap } from '../../../src/core/result.js';

describe('Result pattern', () => {
  describe('ok', () => {
    it('creates an Ok result', () => {
      const result = ok(42);
      expect(result.ok).toBe(true);
    });

    it('holds the value', () => {
      const result = ok('hello');
      if (result.ok) expect(result.value).toBe('hello');
    });
  });

  describe('err', () => {
    it('creates an Err result', () => {
      const result = err(new Error('oops'));
      expect(result.ok).toBe(false);
    });

    it('holds the error', () => {
      const result = err(new Error('oops'));
      if (!result.ok) expect(result.error.message).toBe('oops');
    });
  });

  describe('isOk', () => {
    it('returns true for Ok results', () => {
      expect(isOk(ok(1))).toBe(true);
    });

    it('returns false for Err results', () => {
      expect(isOk(err(new Error()))).toBe(false);
    });
  });

  describe('isErr', () => {
    it('returns true for Err results', () => {
      expect(isErr(err(new Error()))).toBe(true);
    });

    it('returns false for Ok results', () => {
      expect(isErr(ok(1))).toBe(false);
    });
  });

  describe('unwrap', () => {
    it('returns value for Ok results', () => {
      expect(unwrap(ok(99))).toBe(99);
    });

    it('throws error for Err results', () => {
      expect(() => unwrap(err(new Error('boom')))).toThrow('boom');
    });
  });
});
