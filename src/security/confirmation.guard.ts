import { randomUUID } from 'node:crypto';

import {
  ConfirmationExpiredError,
  ConfirmationInvalidError,
} from '../core/errors.js';

const TOKEN_TTL_MS = 30_000;

export interface DestructiveAction {
  tool: string;
  exchange: string;
  symbol?: string;
  side?: string;
  amount?: number;
  price?: number;
  orderId?: string;
  estimatedUsd?: number;
}

export interface ConfirmationRequired {
  requiresConfirmation: true;
  summary: string;
  confirmationToken: string;
  expiresAt: string;
  action: DestructiveAction;
}

interface StoredToken {
  action: DestructiveAction;
  expiresAt: number;
}

/**
 * Guards destructive actions behind a two-step confirmation flow.
 * First call returns ConfirmationRequired; second call with the token executes the action.
 */
export class ConfirmationGuard {
  private readonly enabled: boolean;
  private readonly tokens = new Map<string, StoredToken>();

  constructor(confirmDestructiveActions: boolean) {
    this.enabled = confirmDestructiveActions;
  }

  /**
   * Checks if the action should be intercepted.
   * Returns ConfirmationRequired if confirmation is needed, or null if the action can proceed.
   * Call this before executing any destructive operation.
   */
  intercept(action: DestructiveAction, confirmationToken?: string): ConfirmationRequired | null {
    if (!this.enabled) return null;

    if (confirmationToken) {
      this.validateToken(confirmationToken, action);
      this.tokens.delete(confirmationToken);
      return null;
    }

    return this.createChallenge(action);
  }

  private createChallenge(action: DestructiveAction): ConfirmationRequired {
    const token = randomUUID();
    const expiresAt = Date.now() + TOKEN_TTL_MS;

    this.tokens.set(token, { action, expiresAt });

    const summary = this.buildSummary(action);

    return {
      requiresConfirmation: true,
      summary,
      confirmationToken: token,
      expiresAt: new Date(expiresAt).toISOString(),
      action,
    };
  }

  private validateToken(token: string, action: DestructiveAction): void {
    const stored = this.tokens.get(token);

    if (!stored) {
      throw new ConfirmationInvalidError('token not found or already used');
    }

    if (Date.now() > stored.expiresAt) {
      this.tokens.delete(token);
      throw new ConfirmationExpiredError();
    }

    if (stored.action.tool !== action.tool || stored.action.exchange !== action.exchange) {
      throw new ConfirmationInvalidError(
        'token was issued for a different action — do not reuse tokens',
      );
    }
  }

  private buildSummary(action: DestructiveAction): string {
    const parts: string[] = [`Action: ${action.tool}`, `Exchange: ${action.exchange}`];
    if (action.symbol) parts.push(`Symbol: ${action.symbol}`);
    if (action.side) parts.push(`Side: ${action.side}`);
    if (action.amount !== undefined) parts.push(`Amount: ${action.amount}`);
    if (action.price !== undefined) parts.push(`Price: ${action.price}`);
    if (action.orderId) parts.push(`Order ID: ${action.orderId}`);
    if (action.estimatedUsd !== undefined) parts.push(`Estimated value: ~$${action.estimatedUsd.toFixed(2)} USD`);
    return parts.join(' | ');
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Removes all expired tokens. Call periodically to avoid memory growth. */
  pruneExpiredTokens(): void {
    const now = Date.now();
    for (const [token, stored] of this.tokens.entries()) {
      if (now > stored.expiresAt) this.tokens.delete(token);
    }
  }
}
