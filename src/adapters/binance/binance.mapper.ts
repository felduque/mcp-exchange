import type { Ticker, OrderBook, OrderBookEntry, OHLCV, Balance, AccountBalances, Order, Trade } from '../../core/types.js';
import type { ExchangeMode } from '../../core/types.js';

// ccxt unified types — using unknown for raw ccxt output, we validate shape at runtime
type CcxtTicker = {
  symbol: string;
  bid: number | undefined;
  ask: number | undefined;
  last: number | undefined;
  high: number | undefined;
  low: number | undefined;
  baseVolume: number | undefined;
  quoteVolume: number | undefined;
  change: number | undefined;
  percentage: number | undefined;
  timestamp: number | undefined;
};

type CcxtOrderBook = {
  bids: [number, number][];
  asks: [number, number][];
  timestamp: number | undefined;
};

type CcxtBalance = {
  free: Record<string, number>;
  used: Record<string, number>;
  total: Record<string, number>;
};

type CcxtOHLCV = [number, number, number, number, number, number];

type CcxtOrder = {
  id: string;
  clientOrderId: string | undefined;
  symbol: string;
  side: string;
  type: string;
  status: string;
  price: number | undefined;
  stopPrice: number | undefined;
  amount: number;
  filled: number;
  remaining: number;
  cost: number;
  fee: { currency: string; cost: number; rate?: number } | undefined;
  timestamp: number;
  lastUpdateTimestamp: number | undefined;
};

export function mapTicker(raw: CcxtTicker, mode: ExchangeMode): Ticker {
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

export function mapOrderBook(raw: CcxtOrderBook, symbol: string, mode: ExchangeMode): OrderBook {
  return {
    symbol,
    exchange: 'binance',
    mode,
    bids: raw.bids.map(mapOrderBookEntry),
    asks: raw.asks.map(mapOrderBookEntry),
    timestamp: raw.timestamp ?? Date.now(),
  };
}

function mapOrderBookEntry([price, amount]: [number, number]): OrderBookEntry {
  return { price, amount };
}

export function mapBalances(raw: CcxtBalance, mode: ExchangeMode): AccountBalances {
  const balances: Balance[] = Object.keys(raw.total)
    .filter((currency) => raw.total[currency] > 0)
    .map((currency) => ({
      currency,
      free: raw.free[currency] ?? 0,
      used: raw.used[currency] ?? 0,
      total: raw.total[currency] ?? 0,
    }));

  return {
    exchange: 'binance',
    mode,
    balances,
    timestamp: Date.now(),
  };
}

export function mapOHLCV(raw: CcxtOHLCV[]): OHLCV[] {
  return raw.map(([timestamp, open, high, low, close, volume]) => ({
    timestamp,
    open,
    high,
    low,
    close,
    volume,
  }));
}

export function mapOrder(raw: CcxtOrder, mode: ExchangeMode): Order {
  return {
    id: raw.id,
    clientOrderId: raw.clientOrderId,
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    side: raw.side === 'buy' ? 'buy' : 'sell',
    type: mapOrderType(raw.type),
    status: mapOrderStatus(raw.status),
    price: raw.price,
    stopPrice: raw.stopPrice,
    amount: raw.amount,
    filled: raw.filled,
    remaining: raw.remaining,
    cost: raw.cost,
    fee: raw.fee
      ? { currency: raw.fee.currency, cost: raw.fee.cost, rate: raw.fee.rate }
      : undefined,
    timestamp: raw.timestamp,
    updatedAt: raw.lastUpdateTimestamp,
  };
}

type CcxtTrade = {
  id: string;
  order: string | undefined;
  symbol: string;
  side: string;
  price: number;
  amount: number;
  cost: number;
  fee: { currency: string; cost: number; rate?: number } | undefined;
  takerOrMaker: string | undefined;
  timestamp: number;
};

export function mapTrade(raw: CcxtTrade, mode: ExchangeMode): Trade {
  return {
    id: raw.id,
    orderId: raw.order ?? '',
    symbol: raw.symbol,
    exchange: 'binance',
    mode,
    side: raw.side === 'buy' ? 'buy' : 'sell',
    price: raw.price,
    amount: raw.amount,
    cost: raw.cost,
    fee: raw.fee
      ? { currency: raw.fee.currency, cost: raw.fee.cost, rate: raw.fee.rate }
      : undefined,
    maker: raw.takerOrMaker === 'maker',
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
