import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import type { CryptoMcpError } from '../core/errors.js';
import type { ExchangeRegistry } from '../core/exchange.registry.js';
import type { Logger } from '../infra/logger.js';
import { AccountService } from '../modules/account/account.service.js';
import { MarketService } from '../modules/market/market.service.js';
import { TradingService } from '../modules/trading/trading.service.js';
import type { AuditLogger } from '../security/audit.logger.js';
import type { ConfirmationGuard } from '../security/confirmation.guard.js';
import type { OrderGuard } from '../security/order.guard.js';
import type { ReadOnlyGuard } from '../security/read-only.guard.js';

export interface SecurityConfig {
  maxOrderSizeUsd: number;
  maxDailyOrders: number;
  allowedSymbols: string[];
}

export interface McpServerConfig {
  registry: ExchangeRegistry;
  readOnlyGuard: ReadOnlyGuard;
  confirmationGuard: ConfirmationGuard;
  orderGuard: OrderGuard;
  auditLogger: AuditLogger;
  securityConfig: SecurityConfig;
  logger: Logger;
}

/** Wraps any domain error into a structured MCP error response the agent can parse. */
function errorResponse(error: unknown): { content: { type: 'text'; text: string }[]; isError: true } {
  if (error instanceof Error && 'code' in error) {
    const e = error as CryptoMcpError;
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: true, code: e.code, message: e.message, retryable: e.retryable, exchange: e.exchange }) }],
      isError: true,
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: true, code: 'UNKNOWN', message: String(error) }) }],
    isError: true,
  };
}

function ok(data: unknown): { content: { type: 'text'; text: string }[] } {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

export async function createMcpServer(config: McpServerConfig): Promise<void> {
  const { registry, readOnlyGuard, confirmationGuard, orderGuard, auditLogger, securityConfig, logger } = config;
  const market = new MarketService(registry);
  const account = new AccountService(registry);
  const trading = new TradingService(registry);

  const server = new McpServer({
    name: 'crypto-mcp',
    version: '0.1.0',
  });

  // ─── list_exchanges ─────────────────────────────────────────────────────────
  server.tool(
    'list_exchanges',
    'List all configured exchanges, their mode (testnet/live) and supported features.',
    {},
    async () => {
      try {
        const exchanges = market.listExchanges().map((a) => a.getInfo());
        return ok({ exchanges });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_ticker ─────────────────────────────────────────────────────────────
  server.tool(
    'get_ticker',
    'Get the current price and 24h statistics for a trading pair.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair in unified format, e.g. "BTC/USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        logger.debug({ exchange, symbol }, 'get_ticker called');
        const ticker = await market.getTicker(exchange, symbol);
        return ok(ticker);
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'get_ticker failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_orderbook ──────────────────────────────────────────────────────────
  server.tool(
    'get_orderbook',
    'Get the order book (bids and asks) for a trading pair.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      depth: z.number().int().min(1).max(100).optional().describe('Number of levels on each side. Default: 20'),
    },
    async ({ exchange, symbol, depth }) => {
      try {
        const book = await market.getOrderBook(exchange, symbol, depth);
        return ok(book);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── list_symbols ───────────────────────────────────────────────────────────
  server.tool(
    'list_symbols',
    'List all available trading pairs on an exchange.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
    },
    async ({ exchange }) => {
      try {
        const symbols = await market.getSymbols(exchange);
        return ok({ exchange, count: symbols.length, symbols });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_balances ───────────────────────────────────────────────────────────
  server.tool(
    'get_balances',
    'Get account balances. Omit exchange to fetch from all configured exchanges.',
    {
      exchange: z.string().optional().describe('Exchange ID. Omit to fetch from all exchanges.'),
    },
    async ({ exchange }) => {
      try {
        if (exchange) {
          const balances = await account.getBalances(exchange);
          return ok(balances);
        }
        const all = await account.getAllBalances();
        return ok({ exchanges: all });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_open_orders ────────────────────────────────────────────────────────
  server.tool(
    'get_open_orders',
    'Get all open orders. Filter by symbol, side, or type.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Trading pair to filter by, e.g. "BTC/USDT"'),
      side: z.enum(['buy', 'sell']).optional().describe('Filter by side'),
      type: z.enum(['market', 'limit', 'stop_limit', 'stop_market']).optional().describe('Filter by order type'),
    },
    async ({ exchange, symbol, side, type }) => {
      try {
        let orders = await registry.get(exchange).getOpenOrders({ exchange, symbol });
        if (side) orders = orders.filter((o) => o.side === side);
        if (type) orders = orders.filter((o) => o.type === type);
        return ok({ exchange, symbol, side, type, count: orders.length, orders });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── create_order ───────────────────────────────────────────────────────────
  server.tool(
    'create_order',
    [
      'Place a new spot order on an exchange.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled (default), the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
      'Supported types: market, limit, stop_limit, stop_market.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      side: z.enum(['buy', 'sell']).describe('Order side'),
      type: z.enum(['market', 'limit', 'stop_limit', 'stop_market']).describe('Order type'),
      amount: z.number().positive().describe('Quantity in base currency'),
      price: z.number().positive().optional().describe('Limit price. Required for limit and stop_limit orders.'),
      stopPrice: z.number().positive().optional().describe('Trigger price for stop orders.'),
      clientOrderId: z.string().optional().describe('Optional client-defined order ID.'),
      confirmationToken: z.string().optional().describe('Token returned from the first call. Required for the second step.'),
    },
    async ({ exchange, symbol, side, type, amount, price, stopPrice, clientOrderId, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('create_order');

        const estimatedUsd = price ? price * amount : 0;
        const params = { exchange, symbol, side, type, amount, price, stopPrice, clientOrderId, confirmationToken };

        orderGuard.validate(params, estimatedUsd);

        const challenge = confirmationGuard.intercept(
          { tool: 'create_order', exchange, symbol, side, amount, price, estimatedUsd },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const order = await trading.createOrder(params);
        orderGuard.recordOrder(exchange);

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'create_order',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, side, type, amount, price, stopPrice, clientOrderId },
          result: { orderId: order.id, status: order.status },
        });

        return ok(order);
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'create_order failed');
        return errorResponse(e);
      }
    },
  );

  // ─── cancel_order ───────────────────────────────────────────────────────────
  server.tool(
    'cancel_order',
    [
      'Cancel an open order by ID.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled (default), the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      orderId: z.string().describe('Exchange-assigned order ID to cancel'),
      symbol: z.string().describe('Trading pair the order belongs to, e.g. "BTC/USDT"'),
      confirmationToken: z.string().optional().describe('Token returned from the first call.'),
    },
    async ({ exchange, orderId, symbol, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('cancel_order');

        const challenge = confirmationGuard.intercept(
          { tool: 'cancel_order', exchange, symbol, orderId },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const order = await trading.cancelOrder({ exchange, orderId, symbol });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'cancel_order',
          exchange,
          mode: registry.get(exchange).mode,
          params: { orderId, symbol },
          result: { status: order.status },
        });

        return ok(order);
      } catch (e) {
        logger.error({ exchange, orderId, symbol, error: String(e) }, 'cancel_order failed');
        return errorResponse(e);
      }
    },
  );

  // ─── cancel_all_orders ──────────────────────────────────────────────────────
  server.tool(
    'cancel_all_orders',
    [
      'Cancel ALL open orders for a symbol on an exchange.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled (default), the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
      'Note: Binance requires a symbol — cannot cancel across all symbols in one call.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair whose open orders to cancel, e.g. "BTC/USDT"'),
      confirmationToken: z.string().optional().describe('Token returned from the first call.'),
    },
    async ({ exchange, symbol, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('cancel_all_orders');

        const challenge = confirmationGuard.intercept(
          { tool: 'cancel_all_orders', exchange, symbol },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const orders = await trading.cancelAllOrders({ exchange, symbol });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'cancel_all_orders',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol },
          result: { cancelledCount: orders.length },
        });

        return ok({ exchange, symbol, cancelledCount: orders.length, orders });
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'cancel_all_orders failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_order_history ──────────────────────────────────────────────────────
  server.tool(
    'get_order_history',
    [
      'Fetch historical orders for a symbol (all statuses: filled, cancelled, rejected, partial).',
      'Binance requires a symbol. Max 1000 results.',
      'When using since + until, the range must be ≤ 24 hours (Binance limitation).',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT". Required for Binance.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms. Range with since must be ≤ 24h.'),
      status: z.enum(['open', 'closed', 'canceled', 'partial', 'rejected']).optional().describe('Filter by order status.'),
      side: z.enum(['buy', 'sell']).optional().describe('Filter by side.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results. Default: 500.'),
    },
    async ({ exchange, symbol, since, until, status, side, limit }) => {
      try {
        let orders = await trading.getOrderHistory({ exchange, symbol, since, until, limit });
        if (status) orders = orders.filter((o) => o.status === status);
        if (side) orders = orders.filter((o) => o.side === side);
        return ok({ exchange, symbol, count: orders.length, orders });
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'get_order_history failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_closed_orders ──────────────────────────────────────────────────────
  server.tool(
    'get_closed_orders',
    [
      'Fetch fully executed (filled) orders for a symbol.',
      'Convenience wrapper over get_order_history filtered to status=closed.',
      'Binance requires a symbol. Range since→until must be ≤ 24h.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      side: z.enum(['buy', 'sell']).optional().describe('Filter by side.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results. Default: 500.'),
    },
    async ({ exchange, symbol, since, until, side, limit }) => {
      try {
        let orders = await trading.getOrderHistory({ exchange, symbol, since, until, limit });
        orders = orders.filter((o) => o.status === 'closed');
        if (side) orders = orders.filter((o) => o.side === side);
        return ok({ exchange, symbol, count: orders.length, orders });
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'get_closed_orders failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_order ──────────────────────────────────────────────────────────────
  server.tool(
    'get_order',
    'Get the current status and details of a single order by its ID.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      orderId: z.string().describe('Exchange-assigned order ID'),
      symbol: z.string().describe('Trading pair the order belongs to, e.g. "BTC/USDT"'),
    },
    async ({ exchange, orderId, symbol }) => {
      try {
        const order = await trading.getOrder(exchange, orderId, symbol);
        return ok(order);
      } catch (e) {
        logger.error({ exchange, orderId, symbol, error: String(e) }, 'get_order failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_trades ─────────────────────────────────────────────────────────────
  server.tool(
    'get_trades',
    [
      'Fetch your trade history (individual fills) for a symbol.',
      'Each order can generate multiple trades. Useful for precise P&L calculation.',
      'Binance requires a symbol. Range since→until must be ≤ 24h.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      orderId: z.string().optional().describe('Filter trades by a specific order ID.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results. Default: 500.'),
    },
    async ({ exchange, symbol, since, until, orderId, limit }) => {
      try {
        const trades = await trading.getTrades({ exchange, symbol, since, until, orderId, limit });
        return ok({ exchange, symbol, count: trades.length, trades });
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'get_trades failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_ohlcv ──────────────────────────────────────────────────────────────
  server.tool(
    'get_ohlcv',
    'Fetch OHLCV (candlestick) data for a trading pair. Useful for price analysis.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      timeframe: z
        .enum(['1m', '5m', '15m', '1h', '4h', '1d', '1w'])
        .describe('Candle interval'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Number of candles. Default: 100.'),
    },
    async ({ exchange, symbol, timeframe, since, limit }) => {
      try {
        const candles = await registry.get(exchange).getOHLCV({ exchange, symbol, timeframe, since, limit });
        return ok({ exchange, symbol, timeframe, count: candles.length, candles });
      } catch (e) {
        logger.error({ exchange, symbol, timeframe, error: String(e) }, 'get_ohlcv failed');
        return errorResponse(e);
      }
    },
  );

  // ─── ping_exchange ───────────────────────────────────────────────────────────
  server.tool(
    'ping_exchange',
    'Check connectivity and API key validity for an exchange. Returns round-trip latency.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
    },
    async ({ exchange }) => {
      try {
        const start = Date.now();
        await registry.get(exchange).ping();
        const latencyMs = Date.now() - start;
        const info = registry.get(exchange).getInfo();
        return ok({ exchange, mode: info.mode, status: 'ok', latencyMs });
      } catch (e) {
        logger.error({ exchange, error: String(e) }, 'ping_exchange failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_capabilities ───────────────────────────────────────────────────────
  server.tool(
    'get_capabilities',
    'List all available MCP tools and their restrictions for a given exchange and mode. Shows which tools require confirmation, are blocked in read-only mode, or have testnet limitations.',
    {
      exchange: z.string().optional().describe('Exchange ID. Omit to show capabilities for all exchanges.'),
    },
    async ({ exchange }) => {
      try {
        const adapters = exchange ? [registry.get(exchange)] : market.listExchanges();
        const isReadOnly = readOnlyGuard.isReadOnly();
        const requiresConfirmation = confirmationGuard.isEnabled();
        const { maxOrderSizeUsd, maxDailyOrders, allowedSymbols } = securityConfig;

        const READ_TOOLS = [
          'list_exchanges', 'get_ticker', 'get_orderbook', 'list_symbols',
          'get_balances', 'get_open_orders',
          'get_order_history', 'get_closed_orders', 'get_order', 'get_trades',
          'get_ohlcv', 'ping_exchange', 'get_capabilities',
        ] as const;

        const WRITE_TOOLS = [
          'create_order', 'cancel_order', 'cancel_all_orders',
        ] as const;

        const TOOL_NOTES: Record<string, string> = {
          get_order_history: 'symbol required; since+until range ≤ 24h (Binance limitation)',
          get_closed_orders: 'symbol required; since+until range ≤ 24h (Binance limitation)',
          get_trades: 'symbol required; since+until range ≤ 24h (Binance limitation)',
          cancel_all_orders: 'symbol required — cannot cancel across all symbols at once (Binance limitation)',
          create_order: 'supported types: market, limit, stop_limit, stop_market',
          get_open_orders: 'filterable by symbol, side, type',
        };

        const result = adapters.map((adapter) => {
          const info = adapter.getInfo();

          const readTools = READ_TOOLS.map((name) => ({
            name,
            available: true,
            ...(TOOL_NOTES[name] ? { note: TOOL_NOTES[name] } : {}),
          }));

          const writeTools = WRITE_TOOLS.map((name) => ({
            name,
            available: !isReadOnly,
            ...(isReadOnly ? { blockedReason: 'READ_ONLY_MODE is enabled' } : {}),
            ...(requiresConfirmation && !isReadOnly ? { requiresConfirmation: true, confirmationTtlSeconds: 30 } : {}),
            ...(TOOL_NOTES[name] ? { note: TOOL_NOTES[name] } : {}),
          }));

          return {
            exchange: info.id,
            name: info.name,
            mode: info.mode,
            features: info.features,
            tools: [...readTools, ...writeTools],
            restrictions: {
              readOnly: isReadOnly,
              confirmDestructiveActions: requiresConfirmation,
              maxOrderSizeUsd: maxOrderSizeUsd === 0 ? 'unlimited' : maxOrderSizeUsd,
              maxDailyOrders: maxDailyOrders === 0 ? 'unlimited' : maxDailyOrders,
              allowedSymbols: allowedSymbols.length === 0 ? 'all' : allowedSymbols,
            },
          };
        });

        return ok(result.length === 1 ? result[0] : result);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  const tools = [
    'list_exchanges', 'get_ticker', 'get_orderbook', 'list_symbols',
    'get_balances', 'get_open_orders',
    'create_order', 'cancel_order', 'cancel_all_orders',
    'get_order_history', 'get_closed_orders', 'get_order', 'get_trades',
    'get_ohlcv', 'ping_exchange', 'get_capabilities',
  ];
  logger.info({ tools }, 'MCP tools registered');

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('MCP server listening on stdio');
}
