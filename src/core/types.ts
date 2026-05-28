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

// ─── Funding & derivatives market data ────────────────────────────────────────

export interface FundingRate {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  fundingRate: number;
  timestamp: number;
  fundingTimestamp?: number;
  nextFundingTimestamp?: number;
  nextFundingRate?: number;
  markPrice?: number;
  indexPrice?: number;
  interval?: string;
}

export interface FundingRateHistoryEntry {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  fundingRate: number;
  timestamp: number;
}

export interface OpenInterestEntry {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  openInterestAmount?: number;
  openInterestValue?: number;
  timestamp: number;
}

export interface LongShortRatioEntry {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  timeframe?: string;
  longShortRatio: number;
  timestamp: number;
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
  side?: 'long' | 'short';
  contracts?: number;
  contractSize?: number;
  leverage?: number;
  entryPrice?: number;
  markPrice?: number;
  liquidationPrice?: number;
  unrealizedPnl?: number;
  realizedPnl?: number;
  collateral?: number;
  marginMode?: string;
  hedged?: boolean;
  initialMargin?: number;
  maintenanceMargin?: number;
  percentage?: number;
  timestamp: number;
}

export interface LeverageTierEntry {
  tier?: number;
  symbol?: Symbol;
  currency?: string;
  minNotional?: number;
  maxNotional?: number;
  maintenanceMarginRate?: number;
  maxLeverage?: number;
}

export interface MarginModificationRecord {
  symbol: string;
  exchange: ExchangeId;
  mode: ExchangeMode;
  type?: string;
  marginMode?: string;
  amount?: number;
  total?: number;
  code?: string;
  status?: string;
  timestamp?: number;
}

// ─── Funding history / liquidations ───────────────────────────────────────────

export interface FundingHistoryEntry {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  code: string;
  id: string;
  amount: number;
  timestamp: number;
}

export interface LiquidationRecord {
  symbol: Symbol;
  exchange: ExchangeId;
  mode: ExchangeMode;
  price: number;
  contracts?: number;
  contractSize?: number;
  side?: string;
  baseValue?: number;
  quoteValue?: number;
  timestamp?: number;
}

// ─── Ledger ───────────────────────────────────────────────────────────────────

export interface LedgerRecord {
  id?: string;
  exchange: ExchangeId;
  mode: ExchangeMode;
  direction?: string;
  account?: string;
  referenceId?: string;
  type?: string;
  currency?: string;
  amount?: number;
  before?: number;
  after?: number;
  status?: string;
  fee?: OrderFee;
  timestamp?: number;
}

// ─── Trading fees ─────────────────────────────────────────────────────────────

export interface TradingFeeRecord {
  exchange: ExchangeId;
  mode: ExchangeMode;
  symbol?: Symbol;
  maker?: number;
  taker?: number;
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

// ─── Params — market data ─────────────────────────────────────────────────────

export interface GetOHLCVParams {
  exchange: string;
  symbol: Symbol;
  timeframe: Timeframe;
  since?: number;
  limit?: number;
}

export interface GetFundingRateHistoryParams {
  exchange: string;
  symbol?: Symbol;
  since?: number;
  limit?: number;
  until?: number;
}

export interface GetOpenInterestHistoryParams {
  exchange: string;
  symbol: Symbol;
  timeframe?: string;
  since?: number;
  limit?: number;
  until?: number;
}

export interface GetLongShortRatioParams {
  exchange: string;
  symbol?: Symbol;
  timeframe?: string;
  since?: number;
  limit?: number;
  until?: number;
}

// ─── Params — orders / trades ─────────────────────────────────────────────────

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

export interface EditOrderParams {
  exchange: string;
  orderId: string;
  symbol: Symbol;
  type: OrderType;
  side: OrderSide;
  amount: number;
  price?: number;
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

export interface GetOrderTradesParams {
  exchange: string;
  orderId: string;
  symbol: Symbol;
  since?: number;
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

// ─── Params — account / positions ────────────────────────────────────────────

export interface SetLeverageParams {
  exchange: string;
  leverage: number;
  symbol?: Symbol;
}

export interface SetMarginModeParams {
  exchange: string;
  marginMode: 'cross' | 'isolated';
  symbol?: Symbol;
}

export interface AddReduceMarginParams {
  exchange: string;
  symbol: Symbol;
  amount: number;
}

export interface GetFundingHistoryParams {
  exchange: string;
  symbol?: Symbol;
  since?: number;
  limit?: number;
  until?: number;
}

export interface GetLiquidationsParams {
  exchange: string;
  symbol?: Symbol;
  since?: number;
  limit?: number;
  until?: number;
}

export interface GetMarginAdjustmentHistoryParams {
  exchange: string;
  symbol?: Symbol;
  type?: 'add' | 'reduce';
  since?: number;
  limit?: number;
  until?: number;
}

// ─── Params — ledger / fees ───────────────────────────────────────────────────

export interface GetLedgerParams {
  exchange: string;
  code?: string;
  since?: number;
  limit?: number;
  until?: number;
}

// ─── Params — conversions ─────────────────────────────────────────────────────

export interface GetConvertQuoteParams {
  exchange: string;
  fromCode: string;
  toCode: string;
  amount?: number;
}

export interface CreateConvertTradeParams {
  exchange: string;
  id: string;
  fromCode: string;
  toCode: string;
  amount?: number;
}

export interface GetConvertHistoryParams {
  exchange: string;
  code?: string;
  since?: number;
  limit?: number;
  until?: number;
}
