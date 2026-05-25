import { describe, it, expect } from 'vitest';

import { ReadOnlyModeError } from '../../../src/core/errors.js';
import { ReadOnlyGuard } from '../../../src/security/read-only.guard.js';

describe('ReadOnlyGuard', () => {
  describe('when enabled', () => {
    const guard = new ReadOnlyGuard(true);

    it('throws ReadOnlyModeError on assertWriteAllowed', () => {
      expect(() => guard.assertWriteAllowed('create_order')).toThrow(ReadOnlyModeError);
    });

    it('includes the tool name in the error', () => {
      expect(() => guard.assertWriteAllowed('cancel_order')).toThrow('cancel_order');
    });

    it('isReadOnly returns true', () => {
      expect(guard.isReadOnly()).toBe(true);
    });
  });

  describe('when disabled', () => {
    const guard = new ReadOnlyGuard(false);

    it('does not throw on assertWriteAllowed', () => {
      expect(() => guard.assertWriteAllowed('create_order')).not.toThrow();
    });

    it('isReadOnly returns false', () => {
      expect(guard.isReadOnly()).toBe(false);
    });
  });
});
