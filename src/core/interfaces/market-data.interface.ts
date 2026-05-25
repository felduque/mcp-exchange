import type { GetOHLCVParams, OHLCV, OrderBook, Symbol, Ticker } from '../types.js';

export interface IMarketData {
  getTicker(symbol: Symbol): Promise<Ticker>;
  getOrderBook(symbol: Symbol, depth?: number): Promise<OrderBook>;
  getOHLCV(params: GetOHLCVParams): Promise<OHLCV[]>;
  getSymbols(): Promise<Symbol[]>;
}
