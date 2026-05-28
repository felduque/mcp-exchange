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
import type {
  ADL,
  Greeks,
  Leverage,
  Leverages,
  MarginMode,
  MarginModes,
  Option,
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
  AddReduceMarginParams,
  CancelAllOrdersParams,
  CancelOrderParams,
  CreateConvertTradeParams,
  CreateOrderParams,
  EditOrderParams,
  ExchangeInfo,
  ExchangeMode,
  FundingHistoryEntry,
  FundingRate,
  FundingRateHistoryEntry,
  GetConvertHistoryParams,
  GetConvertQuoteParams,
  GetFundingHistoryParams,
  GetFundingRateHistoryParams,
  GetLedgerParams,
  GetLiquidationsParams,
  GetLongShortRatioParams,
  GetMarginAdjustmentHistoryParams,
  GetOHLCVParams,
  GetOpenInterestHistoryParams,
  GetOrdersParams,
  GetOrderTradesParams,
  GetTradesParams,
  LedgerRecord,
  LeverageTierEntry,
  LiquidationRecord,
  LongShortRatioEntry,
  MarginModificationRecord,
  OHLCV,
  OpenInterestEntry,
  Order,
  OrderBook,
  Position,
  SetLeverageParams,
  SetMarginModeParams,
  Symbol,
  Ticker,
  Trade,
  TradingFeeRecord,
} from '../../core/types.js';

import { getBinanceEndpoints } from './binance.endpoints.js';
import {
  mapBalances,
  mapConversion,
  mapFundingHistory,
  mapFundingRate,
  mapFundingRateHistory,
  mapLedgerEntry,
  mapLeverageTier,
  mapLiquidation,
  mapLongShortRatio,
  mapMarginModification,
  mapOHLCV,
  mapOpenInterest,
  mapOrder,
  mapOrderBook,
  mapPosition,
  mapTicker,
  mapTrade,
  mapTradingFee,
  mapTradingFees,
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
        warnOnFetchOpenOrdersWithoutSymbol: false,
      },
    });

    if (config.mode === 'testnet') {
      this.client.setSandboxMode(true);
    }
  }

  async loadTimeDifference(): Promise<void> {
    await this.call(() => this.client.loadTimeDifference());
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
    return mapTicker(raw, this.mode);
  }

  async getTickers(symbols?: Symbol[]): Promise<Ticker[]> {
    const raw = await this.call(() => this.client.fetchTickers(symbols));
    return Object.values(raw).map((t) => mapTicker(t, this.mode));
  }

  async getMarkPrice(symbol: Symbol): Promise<Ticker> {
    const raw = await this.call(() => this.client.fetchMarkPrice(symbol));
    return mapTicker(raw, this.mode);
  }

  async getMarkPrices(symbols?: Symbol[]): Promise<Ticker[]> {
    const raw = await this.call(() => this.client.fetchMarkPrices(symbols));
    return Object.values(raw).map((t) => mapTicker(t, this.mode));
  }

  async getBidsAsks(symbols?: Symbol[]): Promise<Ticker[]> {
    const raw = await this.call(() => this.client.fetchBidsAsks(symbols));
    return Object.values(raw).map((t) => mapTicker(t, this.mode));
  }

  async getOrderBook(symbol: Symbol, depth = 20): Promise<OrderBook> {
    const raw = await this.call(() => this.client.fetchOrderBook(symbol, depth));
    return mapOrderBook(raw, symbol, this.mode);
  }

  async getOHLCV(params: GetOHLCVParams): Promise<OHLCV[]> {
    const raw = await this.call(() =>
      this.client.fetchOHLCV(params.symbol, params.timeframe, params.since, params.limit),
    );
    return mapOHLCV(raw);
  }

  async getSymbols(): Promise<Symbol[]> {
    const markets = await this.call(() => this.client.fetchMarkets());
    return markets
      .filter((m): m is NonNullable<typeof m> => m !== null && m !== undefined && m.spot === true && m.active === true)
      .map((m) => m.symbol)
      .filter((s): s is string => typeof s === 'string' && s.length > 0);
  }

  // ─── Funding rates & open interest ──────────────────────────────────────────

  async getFundingRate(symbol: Symbol): Promise<FundingRate> {
    const raw = await this.call(() => this.client.fetchFundingRate(symbol));
    return mapFundingRate(raw, this.mode);
  }

  async getFundingRates(symbols?: Symbol[]): Promise<FundingRate[]> {
    const raw = await this.call(() => this.client.fetchFundingRates(symbols));
    return Object.values(raw).map((r) => mapFundingRate(r, this.mode));
  }

  async getFundingRateHistory(params: GetFundingRateHistoryParams): Promise<FundingRateHistoryEntry[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchFundingRateHistory(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((r) => mapFundingRateHistory(r, this.mode));
  }

  async getOpenInterest(symbol: Symbol): Promise<OpenInterestEntry> {
    const raw = await this.call(() => this.client.fetchOpenInterest(symbol));
    return mapOpenInterest(raw, this.mode);
  }

  async getOpenInterestHistory(params: GetOpenInterestHistoryParams): Promise<OpenInterestEntry[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchOpenInterestHistory(params.symbol, params.timeframe, params.since, params.limit, extra),
    );
    return raw.map((r) => mapOpenInterest(r, this.mode));
  }

  async getLongShortRatioHistory(params: GetLongShortRatioParams): Promise<LongShortRatioEntry[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchLongShortRatioHistory(params.symbol, params.timeframe, params.since, params.limit, extra),
    );
    return raw.map((r) => mapLongShortRatio(r, this.mode));
  }

  // ─── Account ────────────────────────────────────────────────────────────────

  async getBalances(): Promise<AccountBalances> {
    const raw = await this.call(() => this.client.fetchBalance());
    return mapBalances(raw, this.mode);
  }

  async getPositions(symbols?: Symbol[]): Promise<Position[]> {
    const raw = await this.call(() => this.client.fetchPositions(symbols));
    return raw.map((p) => mapPosition(p, this.mode));
  }

  async getPosition(symbol: Symbol): Promise<Position> {
    const raw = await this.call(() => this.client.fetchPosition(symbol));
    return mapPosition(raw, this.mode);
  }

  async getFundingHistory(params: GetFundingHistoryParams): Promise<FundingHistoryEntry[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchFundingHistory(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((r) => mapFundingHistory(r, this.mode));
  }

  async getMyLiquidations(params: GetLiquidationsParams): Promise<LiquidationRecord[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchMyLiquidations(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((r) => mapLiquidation(r, this.mode));
  }

  // ─── Leverage / margin mode ──────────────────────────────────────────────────

  async setLeverage(params: SetLeverageParams): Promise<unknown> {
    return this.call(() => this.client.setLeverage(params.leverage, params.symbol));
  }

  async setMarginMode(params: SetMarginModeParams): Promise<unknown> {
    return this.call(() => this.client.setMarginMode(params.marginMode, params.symbol));
  }

  async setPositionMode(hedged: boolean, symbol?: Symbol): Promise<unknown> {
    return this.call(() => this.client.setPositionMode(hedged, symbol));
  }

  async getPositionMode(symbol?: Symbol): Promise<{ hedged: boolean }> {
    const raw = await this.call(() => this.client.fetchPositionMode(symbol));
    return { hedged: raw.hedged };
  }

  async getLeverages(symbols?: Symbol[]): Promise<Leverages> {
    return this.call(() => this.client.fetchLeverages(symbols));
  }

  async getLeverage(symbol: Symbol): Promise<Leverage> {
    const all = await this.call(() => this.client.fetchLeverages([symbol]));
    return all[symbol];
  }

  async getLeverageTiers(symbols?: Symbol[]): Promise<Record<string, LeverageTierEntry[]>> {
    const raw = await this.call(() => this.client.fetchLeverageTiers(symbols));
    const result: Record<string, LeverageTierEntry[]> = {};
    for (const [sym, tiers] of Object.entries(raw)) {
      result[sym] = tiers.map(mapLeverageTier);
    }
    return result;
  }

  async getMarginMode(symbol: Symbol): Promise<MarginMode> {
    return this.call(() => this.client.fetchMarginMode(symbol));
  }

  async getMarginModes(symbols?: Symbol[]): Promise<MarginModes> {
    return this.call(() => this.client.fetchMarginModes(symbols));
  }

  async addMargin(params: AddReduceMarginParams): Promise<MarginModificationRecord> {
    const raw = await this.call(() => this.client.addMargin(params.symbol, params.amount));
    return mapMarginModification(raw, this.mode);
  }

  async reduceMargin(params: AddReduceMarginParams): Promise<MarginModificationRecord> {
    const raw = await this.call(() => this.client.reduceMargin(params.symbol, params.amount));
    return mapMarginModification(raw, this.mode);
  }

  async getMarginAdjustmentHistory(params: GetMarginAdjustmentHistoryParams): Promise<MarginModificationRecord[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchMarginAdjustmentHistory(params.symbol, params.type, params.since, params.limit, extra),
    );
    return raw.map((r) => mapMarginModification(r, this.mode));
  }

  // ─── ADL rank ────────────────────────────────────────────────────────────────

  async getADLRank(symbol: Symbol): Promise<ADL> {
    return this.call(() => this.client.fetchADLRank(symbol));
  }

  async getPositionsADLRank(symbols?: Symbol[]): Promise<ADL[]> {
    return this.call(() => this.client.fetchPositionsADLRank(symbols));
  }

  // ─── Options / Greeks ────────────────────────────────────────────────────────

  async getGreeks(symbol: Symbol): Promise<Greeks> {
    return this.call(() => this.client.fetchGreeks(symbol));
  }

  async getAllGreeks(symbols?: Symbol[]): Promise<Greeks[]> {
    return this.call(() => this.client.fetchAllGreeks(symbols));
  }

  async getOption(symbol: Symbol): Promise<Option> {
    return this.call(() => this.client.fetchOption(symbol));
  }

  async getSettlementHistory(symbol?: Symbol, since?: number, limit?: number): Promise<unknown[]> {
    return this.call(() => this.client.fetchSettlementHistory(symbol, since, limit));
  }

  async getMySettlementHistory(symbol?: Symbol, since?: number, limit?: number): Promise<unknown[]> {
    return this.call(() => this.client.fetchMySettlementHistory(symbol, since, limit));
  }

  // ─── Ledger ─────────────────────────────────────────────────────────────────

  async getLedger(params: GetLedgerParams): Promise<LedgerRecord[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchLedger(params.code, params.since, params.limit, extra),
    );
    return raw.map((r) => mapLedgerEntry(r, this.mode));
  }

  async getLedgerEntry(id: string, code?: string): Promise<LedgerRecord> {
    const raw = await this.call(() => this.client.fetchLedgerEntry(id, code));
    return mapLedgerEntry(raw, this.mode);
  }

  // ─── Trading fees ────────────────────────────────────────────────────────────

  async getTradingFee(symbol: Symbol): Promise<TradingFeeRecord> {
    const raw = await this.call(() => this.client.fetchTradingFee(symbol));
    return mapTradingFee(raw, this.mode, symbol);
  }

  async getTradingFees(): Promise<TradingFeeRecord[]> {
    const raw = await this.call(() => this.client.fetchTradingFees());
    return mapTradingFees(raw, this.mode);
  }

  // ─── Conversions ─────────────────────────────────────────────────────────────

  async getConvertQuote(params: GetConvertQuoteParams): Promise<ReturnType<typeof mapConversion>> {
    const raw = await this.call(() =>
      this.client.fetchConvertQuote(params.fromCode, params.toCode, params.amount),
    );
    return mapConversion(raw, this.mode);
  }

  async createConvertTrade(params: CreateConvertTradeParams): Promise<ReturnType<typeof mapConversion>> {
    const raw = await this.call(() =>
      this.client.createConvertTrade(params.id, params.fromCode, params.toCode, params.amount),
    );
    return mapConversion(raw, this.mode);
  }

  async getConvertTrade(id: string, code?: string): Promise<ReturnType<typeof mapConversion>> {
    const raw = await this.call(() => this.client.fetchConvertTrade(id, code));
    return mapConversion(raw, this.mode);
  }

  async getConvertTradeHistory(params: GetConvertHistoryParams): Promise<ReturnType<typeof mapConversion>[]> {
    const extra = params.until ? { until: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchConvertTradeHistory(params.code, params.since, params.limit, extra),
    );
    return raw.map((r) => mapConversion(r, this.mode));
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
    return mapOrder(raw, this.mode);
  }

  async editOrder(params: EditOrderParams): Promise<Order> {
    const raw = await this.call(() =>
      this.client.editOrder(
        params.orderId,
        params.symbol,
        params.type,
        params.side,
        params.amount,
        params.price,
      ),
    );
    return mapOrder(raw, this.mode);
  }

  async cancelOrder(params: CancelOrderParams): Promise<Order> {
    const raw = await this.call(() =>
      this.client.cancelOrder(params.orderId, params.symbol),
    );
    return mapOrder(raw, this.mode);
  }

  async cancelAllOrders(params: CancelAllOrdersParams): Promise<Order[]> {
    const raw = await this.call(() => this.client.cancelAllOrders(params.symbol));
    return raw.map((o) => mapOrder(o, this.mode));
  }

  async getOpenOrders(params: GetOrdersParams): Promise<Order[]> {
    const raw = await this.call(() =>
      this.client.fetchOpenOrders(params.symbol, params.since, params.limit),
    );
    return raw.map((o) => mapOrder(o, this.mode));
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
    return raw.map((o) => mapOrder(o, this.mode));
  }

  async getClosedOrders(params: GetOrdersParams): Promise<Order[]> {
    const extra = params.until ? { endTime: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchClosedOrders(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((o) => mapOrder(o, this.mode));
  }

  async getCanceledOrders(params: GetOrdersParams): Promise<Order[]> {
    const extra = params.until ? { endTime: params.until } : undefined;
    const raw = await this.call(() =>
      this.client.fetchCanceledOrders(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((o) => mapOrder(o, this.mode));
  }

  async getOrder(orderId: string, symbol: string): Promise<Order> {
    const raw = await this.call(() =>
      this.client.fetchOrder(orderId, symbol),
    );
    return mapOrder(raw, this.mode);
  }

  async getOrderTrades(params: GetOrderTradesParams): Promise<Trade[]> {
    const raw = await this.call(() =>
      this.client.fetchOrderTrades(params.orderId, params.symbol, params.since, params.limit),
    );
    return raw.map((t) => mapTrade(t, this.mode));
  }

  async getTrades(params: GetTradesParams): Promise<Trade[]> {
    const extra: Record<string, unknown> = {};
    if (params.until) extra['endTime'] = params.until;
    if (params.orderId) extra['orderId'] = params.orderId;
    const raw = await this.call(() =>
      this.client.fetchMyTrades(params.symbol, params.since, params.limit, extra),
    );
    return raw.map((t) => mapTrade(t, this.mode));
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
