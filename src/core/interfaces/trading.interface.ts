import type {
  CancelAllOrdersParams,
  CancelOrderParams,
  CreateOrderParams,
  EditOrderParams,
  GetOrdersParams,
  GetOrderTradesParams,
  GetTradesParams,
  Order,
  Trade,
} from '../types.js';

export interface ITrading {
  createOrder(params: CreateOrderParams): Promise<Order>;
  cancelOrder(params: CancelOrderParams): Promise<Order>;
  cancelAllOrders(params: CancelAllOrdersParams): Promise<Order[]>;
  editOrder(params: EditOrderParams): Promise<Order>;
  getOpenOrders(params: GetOrdersParams): Promise<Order[]>;
  getOrderHistory(params: GetOrdersParams): Promise<Order[]>;
  getClosedOrders(params: GetOrdersParams): Promise<Order[]>;
  getCanceledOrders(params: GetOrdersParams): Promise<Order[]>;
  getOrder(orderId: string, symbol: string): Promise<Order>;
  getOrderTrades(params: GetOrderTradesParams): Promise<Trade[]>;
  getTrades(params: GetTradesParams): Promise<Trade[]>;
}
