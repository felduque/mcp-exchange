import {
  binance as BinanceCcxt,
  AuthenticationError as CcxtAuthError,
  RateLimitExceeded as CcxtRateLimitExceeded,
  InsufficientFunds as CcxtInsufficientFunds,
  OrderNotFound as CcxtOrderNotFound,
  BadSymbol as CcxtBadSymbol,
  NetworkError as CcxtNetworkError,
  RequestTimeout as CcxtRequestTimeout,
  NotSupported as CcxtNotSupported,
  ExchangeError as CcxtExchangeError,
} from 'ccxt';

import {
  AuthenticationError,
  ExchangeError,
  InsufficientFundsError,
  NetworkError,
  OrderNotFoundError,
  RateLimitError,
  SymbolNotFoundError,
  TestnetNotSupportedError,
  TimeoutError,
} from '../../core/errors.js';
import type { IExchangeAdapter, IExchangeEndpoints } from '../../core/interfaces/exchange.interface.js';
import type {
  AccountBalances,
  CancelAllOrdersParams,
  CancelOrderParams,
  CreateOrderParams,
  ExchangeInfo,
  ExchangeMode,
  GetOHLCVParams,
  GetOrdersParams,
  GetTradesParams,
  OHLCV,
  Order,
  OrderBook,
  Position,
  Symbol,
  Ticker,
  Trade,
} from '../../core/types.js';

import { getBinanceEndpoints } from './binance.endpoints.js';
import {
  mapBalances,
  mapOHLCV,
  mapOrder,
  mapOrderBook,
  mapTicker,
  mapTrade,
} from './binance.mapper.js';

export interface BinanceAdapterConfig {
  apiKey: string;
  apiSecret: string;
  mode: ExchangeMode;
  requestTimeoutMs: number;
}

export class BinanceAdapter implements IExchangeAdapter {
  readonly id = 'binance';
  readonly mode: ExchangeMode;
  private readonly client: BinanceCcxt;

  constructor(config: BinanceAdapterConfig) {
    this.mode = config.mode;
    this.client = new BinanceCcxt({
      apiKey: config.apiKey,
      secret: config.apiSecret,
      timeout: config.requestTimeoutMs,
      options: {
        defaultType: 'spot',
        adjustForTimeDifference: true,
      },
    });

    if (config.mode === 'testnet') {
      this.client.setSandboxMode(true);
    }
  }

  getInfo(): ExchangeInfo {
    return {
      id: 'binance',
      name: 'Binance',
      mode: this.mode,
      enabled: true,
      features: {
        spot: true,
        futures: false,
        webSocket: true,
        orderHistory: true,
      },
    };
  }

  getEndpoints(): IExchangeEndpoints {
    return getBinanceEndpoints(this.mode);
  }

  async ping(): Promise<void> {
    await this.call(() => this.client.fetchTime());
  }

  // ─── Market data ────────────────────────────────────────────────────────────

  async getTicker(symbol: Symbol): Promise<Ticker> {
    const raw = await this.call(() => this.client.fetchTicker(symbol));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt unified types don't align with our mapper input
    return mapTicker(raw as any, this.mode);
  }

  async getOrderBook(symbol: Symbol, depth = 20): Promise<OrderBook> {
    const raw = await this.call(() => this.client.fetchOrderBook(symbol, depth));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt unified types don't align with our mapper input
    return mapOrderBook(raw as any, symbol, this.mode);
  }

  async getOHLCV(params: GetOHLCVParams): Promise<OHLCV[]> {
    const raw = await this.call(() =>
      this.client.fetchOHLCV(params.symbol, params.timeframe, params.since, params.limit),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt OHLCV type is a tuple
    return mapOHLCV(raw as any);
  }

  async getSymbols(): Promise<Symbol[]> {
    const markets = await this.call(() => this.client.fetchMarkets());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Market type has optional fields
    return (markets as any[])
      .filter((m) => m.spot === true && m.active === true)
      .map((m: { symbol?: string }) => m.symbol)
      .filter((s): s is string => typeof s === 'string' && s.length > 0);
  }

  // ─── Account ────────────────────────────────────────────────────────────────

  async getBalances(): Promise<AccountBalances> {
    const raw = await this.call(() => this.client.fetchBalance());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Balances type is complex
    return mapBalances(raw as any, this.mode);
  }

  async getPositions(_symbol?: Symbol): Promise<Position[]> {
    // Binance Spot has no positions — only futures
    return [];
  }

  // ─── Trading ────────────────────────────────────────────────────────────────

  async createOrder(params: CreateOrderParams): Promise<Order> {
    const extraParams = params.stopPrice ? { stopPrice: params.stopPrice } : undefined;
    const raw = await this.call(() =>
      this.client.createOrder(
        params.symbol,
        params.type,
        params.side,
        params.amount,
        params.price,
        extraParams,
      ),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return mapOrder(raw as any, this.mode);
  }

  async cancelOrder(params: CancelOrderParams): Promise<Order> {
    const raw = await this.call(() =>
      this.client.cancelOrder(params.orderId, params.symbol),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return mapOrder(raw as any, this.mode);
  }

  async cancelAllOrders(params: CancelAllOrdersParams): Promise<Order[]> {
    // DELETE /api/v3/openOrders — requires symbol, available on testnet
    const raw = await this.call(() => this.client.cancelAllOrders(params.symbol));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return (raw as any[]).map((o) => mapOrder(o, this.mode));
  }

  async getOpenOrders(params: GetOrdersParams): Promise<Order[]> {
    const raw = await this.call(() =>
      this.client.fetchOpenOrders(params.symbol, params.since, params.limit),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return (raw as any[]).map((o) => mapOrder(o, this.mode));
  }

  async getOrderHistory(params: GetOrdersParams): Promise<Order[]> {
    if (!params.symbol) {
      throw new ExchangeError(
        'Binance requires a symbol for order history.',
        { hint: 'Provide a symbol in the request.' },
        'binance',
      );
    }
    const extra = params.until ? { endTime: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchOrders(params.symbol, params.since, params.limit, extra),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return (raw as any[]).map((o) => mapOrder(o, this.mode));
  }

  async getTrades(params: GetTradesParams): Promise<Trade[]> {
    const extra: Record<string, unknown> = {};
    if (params.until) extra['endTime'] = params.until;
    if (params.orderId) extra['orderId'] = params.orderId;
    const raw = await this.call(() =>
      this.client.fetchMyTrades(params.symbol, params.since, params.limit, extra),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Trade type differs from domain Trade
    return (raw as any[]).map((t) => mapTrade(t, this.mode));
  }

  async getOrder(orderId: string, symbol: string): Promise<Order> {
    const raw = await this.call(() =>
      this.client.fetchOrder(orderId, symbol),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ccxt Order type differs from domain Order
    return mapOrder(raw as any, this.mode);
  }

  // ─── Error normalization ─────────────────────────────────────────────────────

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      throw this.normalizeError(error);
    }
  }

  private normalizeError(error: unknown): Error {
    if (error instanceof CcxtAuthError) {
      return new AuthenticationError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtRateLimitExceeded) {
      return new RateLimitError(error.message, 5000, 'binance');
    }
    if (error instanceof CcxtInsufficientFunds) {
      return new InsufficientFundsError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtOrderNotFound) {
      return new OrderNotFoundError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtBadSymbol) {
      return new SymbolNotFoundError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtRequestTimeout) {
      return new TimeoutError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtNotSupported) {
      return new TestnetNotSupportedError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtNetworkError) {
      return new NetworkError(error.message, {}, 'binance');
    }
    if (error instanceof CcxtExchangeError) {
      return new ExchangeError(error.message, {}, 'binance');
    }
    if (error instanceof Error) return error;
    return new ExchangeError(String(error), {}, 'binance');
  }
}
