// ─── Exchange mode ────────────────────────────────────────────────────────────

export type ExchangeMode = 'testnet' | 'live';

export type ExchangeId = 'binance' | 'kraken' | 'bybit';

export interface ExchangeInfo {
  id: ExchangeId;
  name: string;
  mode: ExchangeMode;
  enabled: boolean;
  features: ExchangeFeatures;
}

export interface ExchangeFeatures {
  spot: boolean;
  futures: boolean;
  webSocket: boolean;
  orderHistory: boolean;
}

// ─── Market data ──────────────────────────────────────────────────────────────

export type Symbol = string;

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w';

export interface Ticker {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  bid: number;
  ask: number;
  last: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
  change24h: number;
  changePercent24h: number;
  timestamp: number;
}

export interface OrderBookEntry {
  price: number;
  amount: number;
}

export interface OrderBook {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  bids: OrderBookEntry[];
  asks: OrderBookEntry[];
  timestamp: number;
}

export interface OHLCV {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// ─── Account ──────────────────────────────────────────────────────────────────

export interface Balance {
  currency: string;
  free: number;
  used: number;
  total: number;
  usdValue?: number;
}

export interface AccountBalances {
  exchange: ExchangeId;
  mode: ExchangeMode;
  balances: Balance[];
  timestamp: number;
}

export interface Position {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  leverage: number;
  timestamp: number;
}

// ─── Orders ───────────────────────────────────────────────────────────────────

export type OrderSide = 'buy' | 'sell';

export type OrderType = 'market' | 'limit' | 'stop_limit' | 'stop_market';

export type OrderStatus = 'open' | 'closed' | 'canceled' | 'partial' | 'rejected';

export interface Order {
  id: string;
  clientOrderId?: string;
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  side: OrderSide;
  type: OrderType;
  status: OrderStatus;
  price?: number;
  stopPrice?: number;
  amount: number;
  filled: number;
  remaining: number;
  cost: number;
  fee?: OrderFee;
  timestamp: number;
  updatedAt?: number;
}

export interface OrderFee {
  currency: string;
  cost: number;
  rate?: number;
}

export interface CreateOrderParams {
  exchange: string;
  symbol: Symbol;
  side: OrderSide;
  type: OrderType;
  amount: number;
  price?: number;
  stopPrice?: number;
  clientOrderId?: string;
  confirmationToken?: string;
}

export interface CancelOrderParams {
  exchange: string;
  orderId: string;
  symbol: Symbol;
  confirmationToken?: string;
}

export interface CancelAllOrdersParams {
  exchange: string;
  symbol: Symbol;
  confirmationToken?: string;
}

export interface GetOrdersParams {
  exchange: string;
  symbol?: Symbol;
  since?: number;
  until?: number;
  limit?: number;
}

export interface GetTradesParams {
  exchange: string;
  symbol: Symbol;
  since?: number;
  until?: number;
  limit?: number;
  orderId?: string;
}

export interface Trade {
  id: string;
  orderId: string;
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  side: OrderSide;
  price: number;
  amount: number;
  cost: number;
  fee?: OrderFee;
  maker: boolean;
  timestamp: number;
}

export interface GetOHLCVParams {
  exchange: string;
  symbol: Symbol;
  timeframe: Timeframe;
  since?: number;
  limit?: number;
}
