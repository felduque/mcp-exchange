import type {
  CancelAllOrdersParams,
  CancelOrderParams,
  CreateOrderParams,
  GetOrdersParams,
  GetTradesParams,
  Order,
  Trade,
} from '../types.js';

export interface ITrading {
  createOrder(params: CreateOrderParams): Promise<Order>;
  cancelOrder(params: CancelOrderParams): Promise<Order>;
  cancelAllOrders(params: CancelAllOrdersParams): Promise<Order[]>;
  getOpenOrders(params: GetOrdersParams): Promise<Order[]>;
  getOrderHistory(params: GetOrdersParams): Promise<Order[]>;
  getOrder(orderId: string, symbol: string): Promise<Order>;
  getTrades(params: GetTradesParams): Promise<Trade[]>;
}
