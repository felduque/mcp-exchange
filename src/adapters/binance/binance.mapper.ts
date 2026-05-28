import type {
  ADL,
  Conversion as CcxtRawConversion,
  FundingHistory as CcxtRawFundingHistory,
  FundingRate as CcxtRawFundingRate,
  FundingRateHistory as CcxtRawFundingRateHistory,
  Greeks,
  LedgerEntry as CcxtRawLedgerEntry,
  LeverageTier as CcxtRawLeverageTier,
  Liquidation as CcxtRawLiquidation,
  LongShortRatio as CcxtRawLongShortRatio,
  MarginModification as CcxtRawMarginModification,
  Balances as CcxtRawBalances,
  OHLCV as CcxtRawOHLCV,
  OpenInterest as CcxtRawOpenInterest,
  Order as CcxtRawOrder,
  OrderBook as CcxtRawOrderBook,
  Position as CcxtRawPosition,
  Ticker as CcxtRawTicker,
  Trade as CcxtRawTrade,
  TradingFeeInterface,
  TradingFees as CcxtRawTradingFees,
} from 'ccxt';

import type {
  AccountBalances,
  Balance,
  ExchangeMode,
  FundingHistoryEntry,
  FundingRate,
  FundingRateHistoryEntry,
  LedgerRecord,
  LeverageTierEntry,
  LiquidationRecord,
  LongShortRatioEntry,
  MarginModificationRecord,
  OHLCV,
  OpenInterestEntry,
  Order,
  OrderBook,
  OrderBookEntry,
  Position,
  Ticker,
  Trade,
  TradingFeeRecord,
} from '../../core/types.js';

// Re-export ccxt exotic types used by Binance-specific methods
export type { Greeks, ADL };

const BALANCE_METADATA_KEYS = new Set(['info', 'timestamp', 'datetime']);

export function mapTicker(raw: CcxtRawTicker, mode: ExchangeMode): Ticker {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    bid: raw.bid ?? 0,
    ask: raw.ask ?? 0,
    last: raw.last ?? 0,
    high24h: raw.high ?? 0,
    low24h: raw.low ?? 0,
    volume24h: raw.baseVolume ?? 0,
    quoteVolume24h: raw.quoteVolume ?? 0,
    change24h: raw.change ?? 0,
    changePercent24h: raw.percentage ?? 0,
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapOrderBook(raw: CcxtRawOrderBook, symbol: string, mode: ExchangeMode): OrderBook {
  return {
    symbol,
    exchange: 'binance',
    mode,
    bids: raw.bids.map(mapOrderBookEntry),
    asks: raw.asks.map(mapOrderBookEntry),
    timestamp: raw.timestamp ?? Date.now(),
  };
}

function mapOrderBookEntry([price, amount]: [number | undefined, number | undefined]): OrderBookEntry {
  return { price: price ?? 0, amount: amount ?? 0 };
}

export function mapBalances(raw: CcxtRawBalances, mode: ExchangeMode): AccountBalances {
  const balances: Balance[] = Object.keys(raw)
    .filter((key) => !BALANCE_METADATA_KEYS.has(key))
    .map((currency) => {
      const bal = raw[currency];
      return {
        currency,
        free: bal?.free ?? 0,
        used: bal?.used ?? 0,
        total: bal?.total ?? 0,
      };
    })
    .filter((b) => b.total > 0);

  return {
    exchange: 'binance',
    mode,
    balances,
    timestamp: Date.now(),
  };
}

export function mapOHLCV(raw: CcxtRawOHLCV[]): OHLCV[] {
  return raw.map(([timestamp, open, high, low, close, volume]) => ({
    timestamp: timestamp ?? 0,
    open: open ?? 0,
    high: high ?? 0,
    low: low ?? 0,
    close: close ?? 0,
    volume: volume ?? 0,
  }));
}

export function mapOrder(raw: CcxtRawOrder, mode: ExchangeMode): Order {
  return {
    id: raw.id,
    clientOrderId: raw.clientOrderId,
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    side: raw.side === 'buy' ? 'buy' : 'sell',
    type: mapOrderType(raw.type ?? ''),
    status: mapOrderStatus(raw.status ?? ''),
    price: raw.price,
    stopPrice: raw.stopPrice,
    amount: raw.amount,
    filled: raw.filled,
    remaining: raw.remaining,
    cost: raw.cost,
    fee: raw.fee
      ? { currency: raw.fee.currency ?? '', cost: raw.fee.cost ?? 0, rate: raw.fee.rate ?? undefined }
      : undefined,
    timestamp: raw.timestamp,
    updatedAt: raw.lastUpdateTimestamp,
  };
}

export function mapTrade(raw: CcxtRawTrade, mode: ExchangeMode): Trade {
  return {
    id: raw.id ?? '',
    orderId: raw.order ?? '',
    symbol: raw.symbol ?? '',
    exchange: 'binance',
    mode,
    side: raw.side === 'buy' ? 'buy' : 'sell',
    price: raw.price,
    amount: raw.amount ?? 0,
    cost: raw.cost ?? 0,
    fee: raw.fee
      ? { currency: raw.fee.currency ?? '', cost: raw.fee.cost ?? 0, rate: raw.fee.rate ?? undefined }
      : undefined,
    maker: raw.takerOrMaker === 'maker',
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapPosition(raw: CcxtRawPosition, mode: ExchangeMode): Position {
  const side = raw.side === 'long' ? 'long' : raw.side === 'short' ? 'short' : undefined;
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    side,
    contracts: raw.contracts,
    contractSize: raw.contractSize,
    leverage: raw.leverage,
    entryPrice: raw.entryPrice,
    markPrice: raw.markPrice,
    liquidationPrice: raw.liquidationPrice,
    unrealizedPnl: raw.unrealizedPnl,
    realizedPnl: raw.realizedPnl,
    collateral: raw.collateral,
    marginMode: raw.marginMode ?? undefined,
    hedged: raw.hedged,
    initialMargin: raw.initialMargin,
    maintenanceMargin: raw.maintenanceMargin,
    percentage: raw.percentage,
    timestamp: raw.lastUpdateTimestamp ?? Date.now(),
  };
}

export function mapFundingRate(raw: CcxtRawFundingRate, mode: ExchangeMode): FundingRate {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    fundingRate: raw.fundingRate ?? 0,
    timestamp: raw.timestamp ?? Date.now(),
    fundingTimestamp: raw.fundingTimestamp,
    nextFundingTimestamp: raw.nextFundingTimestamp,
    nextFundingRate: raw.nextFundingRate,
    markPrice: raw.markPrice,
    indexPrice: raw.indexPrice,
    interval: raw.interval,
  };
}

export function mapFundingRateHistory(raw: CcxtRawFundingRateHistory, mode: ExchangeMode): FundingRateHistoryEntry {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    fundingRate: raw.fundingRate,
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapOpenInterest(raw: CcxtRawOpenInterest, mode: ExchangeMode): OpenInterestEntry {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    openInterestAmount: raw.openInterestAmount,
    openInterestValue: raw.openInterestValue,
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapLongShortRatio(raw: CcxtRawLongShortRatio, mode: ExchangeMode): LongShortRatioEntry {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    timeframe: raw.timeframe,
    longShortRatio: raw.longShortRatio,
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapFundingHistory(raw: CcxtRawFundingHistory, mode: ExchangeMode): FundingHistoryEntry {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    code: raw.code,
    id: raw.id,
    amount: raw.amount,
    timestamp: raw.timestamp ?? Date.now(),
  };
}

export function mapLiquidation(raw: CcxtRawLiquidation, mode: ExchangeMode): LiquidationRecord {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    price: raw.price,
    contracts: raw.contracts,
    contractSize: raw.contractSize,
    side: raw.side ?? undefined,
    baseValue: raw.baseValue,
    quoteValue: raw.quoteValue,
    timestamp: raw.timestamp,
  };
}

export function mapLedgerEntry(raw: CcxtRawLedgerEntry, mode: ExchangeMode): LedgerRecord {
  return {
    id: raw.id ?? undefined,
    exchange: 'binance',
    mode,
    direction: raw.direction ?? undefined,
    account: raw.account ?? undefined,
    referenceId: raw.referenceId ?? undefined,
    type: raw.type ?? undefined,
    currency: raw.currency ?? undefined,
    amount: raw.amount,
    before: raw.before,
    after: raw.after,
    status: raw.status ?? undefined,
    fee: raw.fee
      ? { currency: raw.fee.currency ?? '', cost: raw.fee.cost ?? 0, rate: raw.fee.rate ?? undefined }
      : undefined,
    timestamp: raw.timestamp,
  };
}

export function mapLeverageTier(raw: CcxtRawLeverageTier): LeverageTierEntry {
  return {
    tier: raw.tier,
    symbol: raw.symbol ?? undefined,
    currency: raw.currency ?? undefined,
    minNotional: raw.minNotional,
    maxNotional: raw.maxNotional,
    maintenanceMarginRate: raw.maintenanceMarginRate,
    maxLeverage: raw.maxLeverage,
  };
}

export function mapTradingFee(raw: TradingFeeInterface, mode: ExchangeMode, symbol?: string): TradingFeeRecord {
  return {
    exchange: 'binance',
    mode,
    symbol: symbol ?? raw.symbol ?? undefined,
    maker: raw.maker ?? undefined,
    taker: raw.taker ?? undefined,
  };
}

export function mapTradingFees(raw: CcxtRawTradingFees, mode: ExchangeMode): TradingFeeRecord[] {
  return Object.entries(raw).map(([symbol, fee]) => mapTradingFee(fee, mode, symbol));
}

export function mapMarginModification(raw: CcxtRawMarginModification, mode: ExchangeMode): MarginModificationRecord {
  return {
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    type: raw.type ?? undefined,
    marginMode: raw.marginMode ?? undefined,
    amount: raw.amount ?? undefined,
    total: raw.total ?? undefined,
    code: raw.code ?? undefined,
    status: raw.status ?? undefined,
    timestamp: raw.timestamp,
  };
}

export function mapConversion(raw: CcxtRawConversion, mode: ExchangeMode): {
  id: string;
  exchange: 'binance';
  mode: ExchangeMode;
  fromCurrency: string;
  fromAmount: number;
  toCurrency: string;
  toAmount: number;
  price: number;
  fee: number;
  timestamp?: number;
} {
  return {
    id: raw.id,
    exchange: 'binance',
    mode,
    fromCurrency: raw.fromCurrency,
    fromAmount: raw.fromAmount,
    toCurrency: raw.toCurrency,
    toAmount: raw.toAmount,
    price: raw.price,
    fee: raw.fee,
    timestamp: raw.timestamp,
  };
}

function mapOrderType(type: string): Order['type'] {
  const map: Record<string, Order['type']> = {
    limit: 'limit',
    market: 'market',
    stop_limit: 'stop_limit',
    stop_market: 'stop_market',
    stop_loss_limit: 'stop_limit',
    take_profit_limit: 'stop_limit',
  };
  return map[type.toLowerCase()] ?? 'limit';
}

function mapOrderStatus(status: string): Order['status'] {
  const map: Record<string, Order['status']> = {
    open: 'open',
    closed: 'closed',
    canceled: 'canceled',
    cancelled: 'canceled',
    partial: 'partial',
    partially_filled: 'partial',
    rejected: 'rejected',
    expired: 'canceled',
  };
  return map[status.toLowerCase()] ?? 'open';
}
