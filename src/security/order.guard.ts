import { OrderLimitExceededError, SymbolNotAllowedError } from '../core/errors.js';
import type { CreateOrderParams } from '../core/types.js';

export interface OrderGuardConfig {
  maxOrderSizeUsd: number;
  maxDailyOrders: number;
  allowedSymbols: string[];
}

interface DailyCount {
  count: number;
  date: string;
}

/** Validates order parameters against configurable safety limits. */
export class OrderGuard {
  private readonly config: OrderGuardConfig;
  private readonly dailyCounts = new Map<string, DailyCount>();

  constructor(config: OrderGuardConfig) {
    this.config = config;
  }

  /**
   * Validates an order before creation.
   * Throws SecurityError subclass if any limit is exceeded.
   */
  validate(params: CreateOrderParams, estimatedUsd: number): void {
    this.checkSymbol(params.symbol);
    this.checkOrderSize(estimatedUsd, params.exchange);
    this.checkDailyLimit(params.exchange);
  }

  /** Called after a successful order creation to track the daily count. */
  recordOrder(exchange: string): void {
    const key = exchange;
    const today = this.todayKey();
    const existing = this.dailyCounts.get(key);

    if (!existing || existing.date !== today) {
      this.dailyCounts.set(key, { count: 1, date: today });
    } else {
      existing.count++;
    }
  }

  private checkSymbol(symbol: string): void {
    if (this.config.allowedSymbols.length === 0) return;
    if (!this.config.allowedSymbols.includes(symbol)) {
      throw new SymbolNotAllowedError(symbol, this.config.allowedSymbols);
    }
  }

  private checkOrderSize(estimatedUsd: number, exchange: string): void {
    if (this.config.maxOrderSizeUsd === 0) return;
    if (estimatedUsd > this.config.maxOrderSizeUsd) {
      throw new OrderLimitExceededError(
        `Order size $${estimatedUsd.toFixed(2)} USD exceeds MAX_ORDER_SIZE_USD ($${this.config.maxOrderSizeUsd}).`,
        { estimatedUsd, maxOrderSizeUsd: this.config.maxOrderSizeUsd },
        exchange,
      );
    }
  }

  private checkDailyLimit(exchange: string): void {
    if (this.config.maxDailyOrders === 0) return;

    const today = this.todayKey();
    const existing = this.dailyCounts.get(exchange);
    const count = existing?.date === today ? existing.count : 0;

    if (count >= this.config.maxDailyOrders) {
      throw new OrderLimitExceededError(
        `Daily order limit (${this.config.maxDailyOrders}) reached for exchange '${exchange}'.`,
        { count, maxDailyOrders: this.config.maxDailyOrders },
        exchange,
      );
    }
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
