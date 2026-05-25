import { ReadOnlyModeError } from '../core/errors.js';

/** Blocks any write operation when READ_ONLY_MODE is enabled. */
export class ReadOnlyGuard {
  private readonly enabled: boolean;

  constructor(readOnlyMode: boolean) {
    this.enabled = readOnlyMode;
  }

  /** Throws ReadOnlyModeError if the guard is active. Call this before any write operation. */
  assertWriteAllowed(toolName: string): void {
    if (this.enabled) {
      throw new ReadOnlyModeError(toolName);
    }
  }

  isReadOnly(): boolean {
    return this.enabled;
  }
}
