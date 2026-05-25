import type { ExchangeInfo, ExchangeMode } from '../types.js';

import type { IAccount } from './account.interface.js';
import type { IMarketData } from './market-data.interface.js';
import type { ITrading } from './trading.interface.js';

/** URL endpoints resolved by mode (testnet vs live). */
export interface IExchangeEndpoints {
  rest: string;
  ws: string;
  wsStream?: string;
}

/**
 * Main port — every exchange adapter must implement this interface.
 * Domain modules depend only on IExchangeAdapter, never on concrete adapters.
 */
export interface IExchangeAdapter extends IMarketData, IAccount, ITrading {
  readonly id: string;
  readonly mode: ExchangeMode;

  /** Returns static metadata about this exchange and its supported features. */
  getInfo(): ExchangeInfo;

  /** Resolves the correct endpoints for the configured mode. */
  getEndpoints(): IExchangeEndpoints;

  /** Tests connectivity and validates API credentials. */
  ping(): Promise<void>;
}
