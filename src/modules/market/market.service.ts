import type { ExchangeRegistry } from '../../core/exchange.registry.js';
import type { OrderBook, Symbol, Ticker } from '../../core/types.js';

export class MarketService {
  constructor(private readonly registry: ExchangeRegistry) {}

  async getTicker(exchangeId: string, symbol: Symbol): Promise<Ticker> {
    return this.registry.get(exchangeId).getTicker(symbol);
  }

  async getOrderBook(exchangeId: string, symbol: Symbol, depth?: number): Promise<OrderBook> {
    return this.registry.get(exchangeId).getOrderBook(symbol, depth);
  }

  async getSymbols(exchangeId: string): Promise<Symbol[]> {
    return this.registry.get(exchangeId).getSymbols();
  }

  listExchanges(): ReturnType<ExchangeRegistry['getAll']> {
    return this.registry.getAll();
  }
}
