import type { ExchangeRegistry } from '../../core/exchange.registry.js';
import type {
  CancelAllOrdersParams,
  CancelOrderParams,
  CreateOrderParams,
  GetOrdersParams,
  GetTradesParams,
  Order,
  Trade,
} from '../../core/types.js';

export class TradingService {
  constructor(private readonly registry: ExchangeRegistry) {}

  async createOrder(params: CreateOrderParams): Promise<Order> {
    return this.registry.get(params.exchange).createOrder(params);
  }

  async cancelOrder(params: CancelOrderParams): Promise<Order> {
    return this.registry.get(params.exchange).cancelOrder(params);
  }

  async cancelAllOrders(params: CancelAllOrdersParams): Promise<Order[]> {
    return this.registry.get(params.exchange).cancelAllOrders(params);
  }

  async getOrderHistory(params: GetOrdersParams): Promise<Order[]> {
    return this.registry.get(params.exchange).getOrderHistory(params);
  }

  async getOrder(exchange: string, orderId: string, symbol: string): Promise<Order> {
    return this.registry.get(exchange).getOrder(orderId, symbol);
  }

  async getTrades(params: GetTradesParams): Promise<Trade[]> {
    return this.registry.get(params.exchange).getTrades(params);
  }
}
