import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import type { BinanceAdapter } from '../adapters/binance/binance.adapter.js';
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

  /** Cast to BinanceAdapter for Binance-specific methods not on IExchangeAdapter. */
  function binance(exchange: string): BinanceAdapter {
    return registry.get(exchange) as unknown as BinanceAdapter;
  }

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

  // ─── get_tickers ────────────────────────────────────────────────────────────
  server.tool(
    'get_tickers',
    'Get current price and 24h statistics for multiple trading pairs at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Trading pairs to fetch. Omit to fetch all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const tickers = await binance(exchange).getTickers(symbols);
        return ok({ exchange, count: tickers.length, tickers });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_mark_price ─────────────────────────────────────────────────────────
  server.tool(
    'get_mark_price',
    'Get the mark price for a futures/perpetual symbol. Used for liquidation calculations.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const price = await binance(exchange).getMarkPrice(symbol);
        return ok(price);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_mark_prices ────────────────────────────────────────────────────────
  server.tool(
    'get_mark_prices',
    'Get mark prices for multiple futures/perpetual symbols at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Futures symbols. Omit to fetch all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const prices = await binance(exchange).getMarkPrices(symbols);
        return ok({ exchange, count: prices.length, prices });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_bids_asks ──────────────────────────────────────────────────────────
  server.tool(
    'get_bids_asks',
    'Get best bid and ask prices for multiple symbols (lightweight alternative to full order books).',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Trading pairs. Omit to fetch all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const tickers = await binance(exchange).getBidsAsks(symbols);
        return ok({ exchange, count: tickers.length, tickers });
      } catch (e) {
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

  // ─── get_funding_rate ───────────────────────────────────────────────────────
  server.tool(
    'get_funding_rate',
    'Get the current funding rate for a perpetual futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Perpetual futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const rate = await binance(exchange).getFundingRate(symbol);
        return ok(rate);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_funding_rates ──────────────────────────────────────────────────────
  server.tool(
    'get_funding_rates',
    'Get current funding rates for multiple perpetual futures symbols at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Perpetual symbols. Omit to fetch all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const rates = await binance(exchange).getFundingRates(symbols);
        return ok({ exchange, count: rates.length, rates });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_funding_rate_history ────────────────────────────────────────────────
  server.tool(
    'get_funding_rate_history',
    'Fetch historical funding rates for a perpetual futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Perpetual symbol, e.g. "BTC/USDT:USDT"'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, until, limit }) => {
      try {
        const history = await binance(exchange).getFundingRateHistory({ exchange, symbol, since, until, limit });
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_open_interest ──────────────────────────────────────────────────────
  server.tool(
    'get_open_interest',
    'Get the current open interest for a futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const oi = await binance(exchange).getOpenInterest(symbol);
        return ok(oi);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_open_interest_history ───────────────────────────────────────────────
  server.tool(
    'get_open_interest_history',
    'Fetch historical open interest data for a futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
      timeframe: z.string().optional().describe('Aggregation interval, e.g. "5m", "1h".'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(500).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, timeframe, since, until, limit }) => {
      try {
        const history = await binance(exchange).getOpenInterestHistory({ exchange, symbol, timeframe, since, until, limit });
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_long_short_ratio_history ────────────────────────────────────────────
  server.tool(
    'get_long_short_ratio_history',
    'Fetch historical long/short ratio data for a futures symbol. Useful for sentiment analysis.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
      timeframe: z.string().optional().describe('Aggregation interval, e.g. "5m", "1h".'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(500).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, timeframe, since, until, limit }) => {
      try {
        const history = await binance(exchange).getLongShortRatioHistory({ exchange, symbol, timeframe, since, until, limit });
        return ok({ exchange, symbol, count: history.length, history });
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

  // ─── get_positions ──────────────────────────────────────────────────────────
  server.tool(
    'get_positions',
    'Get all open futures/perpetual positions. Optionally filter by symbols.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Symbols to filter, e.g. ["BTC/USDT:USDT"]. Omit for all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const positions = await registry.get(exchange).getPositions(symbols);
        return ok({ exchange, count: positions.length, positions });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_position ───────────────────────────────────────────────────────────
  server.tool(
    'get_position',
    'Get details for a single futures/perpetual position by symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const position = await binance(exchange).getPosition(symbol);
        return ok(position);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_funding_history ────────────────────────────────────────────────────
  server.tool(
    'get_funding_history',
    'Fetch your personal funding payment history for perpetual futures positions.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Futures symbol to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, until, limit }) => {
      try {
        const history = await binance(exchange).getFundingHistory({ exchange, symbol, since, until, limit });
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_my_liquidations ────────────────────────────────────────────────────
  server.tool(
    'get_my_liquidations',
    'Fetch your personal liquidation history.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Symbol to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, until, limit }) => {
      try {
        const liquidations = await binance(exchange).getMyLiquidations({ exchange, symbol, since, until, limit });
        return ok({ exchange, symbol, count: liquidations.length, liquidations });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_position_mode ──────────────────────────────────────────────────────
  server.tool(
    'get_position_mode',
    'Get the current position mode (one-way vs hedge/dual mode) for futures.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Symbol (required by some exchanges).'),
    },
    async ({ exchange, symbol }) => {
      try {
        const mode = await binance(exchange).getPositionMode(symbol);
        return ok({ exchange, ...mode });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_leverage ───────────────────────────────────────────────────────────
  server.tool(
    'get_leverage',
    'Get the current leverage setting for a single futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const leverage = await binance(exchange).getLeverage(symbol);
        return ok({ exchange, symbol, leverage });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_leverages ──────────────────────────────────────────────────────────
  server.tool(
    'get_leverages',
    'Get current leverage settings for multiple futures symbols at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Symbols to fetch. Omit for all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const leverages = await binance(exchange).getLeverages(symbols);
        return ok({ exchange, leverages });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_leverage_tiers ─────────────────────────────────────────────────────
  server.tool(
    'get_leverage_tiers',
    'Get leverage tiers (notional brackets and max leverage per bracket) for futures symbols.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Symbols to fetch. Omit for all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const tiers = await binance(exchange).getLeverageTiers(symbols);
        return ok({ exchange, tiers });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_margin_mode ────────────────────────────────────────────────────────
  server.tool(
    'get_margin_mode',
    'Get the current margin mode (cross or isolated) for a futures symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const mode = await binance(exchange).getMarginMode(symbol);
        return ok({ exchange, symbol, marginMode: mode });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_margin_modes ───────────────────────────────────────────────────────
  server.tool(
    'get_margin_modes',
    'Get margin modes (cross or isolated) for multiple futures symbols at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Symbols to fetch. Omit for all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const modes = await binance(exchange).getMarginModes(symbols);
        return ok({ exchange, modes });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_margin_adjustment_history ──────────────────────────────────────────
  server.tool(
    'get_margin_adjustment_history',
    'Fetch the history of manual margin adjustments (add/reduce) on isolated positions.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Symbol to filter by.'),
      type: z.enum(['add', 'reduce']).optional().describe('Adjustment direction.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, type, since, until, limit }) => {
      try {
        const history = await binance(exchange).getMarginAdjustmentHistory({ exchange, symbol, type, since, until, limit });
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_adl_rank ───────────────────────────────────────────────────────────
  server.tool(
    'get_adl_rank',
    'Get the Auto-Deleveraging (ADL) rank for a single futures position.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const adl = await binance(exchange).getADLRank(symbol);
        return ok({ exchange, symbol, adl });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_positions_adl_rank ─────────────────────────────────────────────────
  server.tool(
    'get_positions_adl_rank',
    'Get ADL ranks for all (or selected) open futures positions.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Symbols to fetch. Omit for all positions.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const adlRanks = await binance(exchange).getPositionsADLRank(symbols);
        return ok({ exchange, count: adlRanks.length, adlRanks });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_greeks ─────────────────────────────────────────────────────────────
  server.tool(
    'get_greeks',
    'Get options Greeks (delta, gamma, theta, vega, rho) for a single option symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Option symbol, e.g. "BTC/USDT:BTC-241227-100000-C"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const greeks = await binance(exchange).getGreeks(symbol);
        return ok({ exchange, symbol, greeks });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_all_greeks ─────────────────────────────────────────────────────────
  server.tool(
    'get_all_greeks',
    'Get options Greeks for multiple option symbols at once.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbols: z.array(z.string()).optional().describe('Option symbols. Omit for all.'),
    },
    async ({ exchange, symbols }) => {
      try {
        const greeks = await binance(exchange).getAllGreeks(symbols);
        return ok({ exchange, count: greeks.length, greeks });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_option ─────────────────────────────────────────────────────────────
  server.tool(
    'get_option',
    'Get detailed information (strike, expiry, premium, IV) for a specific option contract.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Option symbol, e.g. "BTC/USDT:BTC-241227-100000-C"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const option = await binance(exchange).getOption(symbol);
        return ok({ exchange, symbol, option });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_settlement_history ──────────────────────────────────────────────────
  server.tool(
    'get_settlement_history',
    'Fetch public settlement/expiry history for futures or options contracts.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Symbol to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, limit }) => {
      try {
        const history = await binance(exchange).getSettlementHistory(symbol, since, limit);
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_my_settlement_history ───────────────────────────────────────────────
  server.tool(
    'get_my_settlement_history',
    'Fetch your personal settlement/expiry history for futures or options positions.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Symbol to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, limit }) => {
      try {
        const history = await binance(exchange).getMySettlementHistory(symbol, since, limit);
        return ok({ exchange, symbol, count: history.length, history });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_ledger ─────────────────────────────────────────────────────────────
  server.tool(
    'get_ledger',
    'Fetch the account ledger (all balance-changing events: trades, funding, fees, etc.).',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      code: z.string().optional().describe('Currency code to filter by, e.g. "USDT".'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, code, since, until, limit }) => {
      try {
        const entries = await binance(exchange).getLedger({ exchange, code, since, until, limit });
        return ok({ exchange, code, count: entries.length, entries });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_ledger_entry ───────────────────────────────────────────────────────
  server.tool(
    'get_ledger_entry',
    'Fetch a single ledger entry by its ID.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      id: z.string().describe('Ledger entry ID.'),
      code: z.string().optional().describe('Currency code (may be required for disambiguation).'),
    },
    async ({ exchange, id, code }) => {
      try {
        const entry = await binance(exchange).getLedgerEntry(id, code);
        return ok(entry);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_trading_fee ────────────────────────────────────────────────────────
  server.tool(
    'get_trading_fee',
    'Get the maker/taker trading fee rates for a specific symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
    },
    async ({ exchange, symbol }) => {
      try {
        const fee = await binance(exchange).getTradingFee(symbol);
        return ok(fee);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_trading_fees ───────────────────────────────────────────────────────
  server.tool(
    'get_trading_fees',
    'Get maker/taker trading fee rates for all symbols on an exchange.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
    },
    async ({ exchange }) => {
      try {
        const fees = await binance(exchange).getTradingFees();
        return ok({ exchange, count: fees.length, fees });
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_convert_quote ──────────────────────────────────────────────────────
  server.tool(
    'get_convert_quote',
    'Get a conversion quote (rate + estimated output) before executing a currency conversion.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      fromCode: z.string().describe('Source currency, e.g. "BTC"'),
      toCode: z.string().describe('Target currency, e.g. "USDT"'),
      amount: z.number().positive().optional().describe('Amount to convert in source currency.'),
    },
    async ({ exchange, fromCode, toCode, amount }) => {
      try {
        const quote = await binance(exchange).getConvertQuote({ exchange, fromCode, toCode, amount });
        return ok(quote);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_convert_trade ──────────────────────────────────────────────────────
  server.tool(
    'get_convert_trade',
    'Get the status and details of a previously submitted conversion trade by its ID.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      id: z.string().describe('Conversion trade ID returned by create_convert_trade.'),
      code: z.string().optional().describe('Currency code (may be required for disambiguation).'),
    },
    async ({ exchange, id, code }) => {
      try {
        const trade = await binance(exchange).getConvertTrade(id, code);
        return ok(trade);
      } catch (e) {
        return errorResponse(e);
      }
    },
  );

  // ─── get_convert_history ────────────────────────────────────────────────────
  server.tool(
    'get_convert_history',
    'Fetch the history of all past currency conversions.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      code: z.string().optional().describe('Currency code to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, code, since, until, limit }) => {
      try {
        const history = await binance(exchange).getConvertTradeHistory({ exchange, code, since, until, limit });
        return ok({ exchange, code, count: history.length, history });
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
      'Binance requires a symbol. Range since→until must be ≤ 24h.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Trading pair, e.g. "BTC/USDT"'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      side: z.enum(['buy', 'sell']).optional().describe('Filter by side.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results. Default: 500.'),
    },
    async ({ exchange, symbol, since, until, side, limit }) => {
      try {
        let orders = await registry.get(exchange).getClosedOrders({ exchange, symbol, since, until, limit });
        if (side) orders = orders.filter((o) => o.side === side);
        return ok({ exchange, symbol, count: orders.length, orders });
      } catch (e) {
        logger.error({ exchange, symbol, error: String(e) }, 'get_closed_orders failed');
        return errorResponse(e);
      }
    },
  );

  // ─── get_canceled_orders ────────────────────────────────────────────────────
  server.tool(
    'get_canceled_orders',
    'Fetch canceled orders for a symbol.',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().optional().describe('Trading pair to filter by.'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      until: z.number().int().optional().describe('End time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, symbol, since, until, limit }) => {
      try {
        const orders = await registry.get(exchange).getCanceledOrders({ exchange, symbol, since, until, limit });
        return ok({ exchange, symbol, count: orders.length, orders });
      } catch (e) {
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

  // ─── get_order_trades ───────────────────────────────────────────────────────
  server.tool(
    'get_order_trades',
    'Get the individual fill trades that make up a specific order (useful for partially filled orders).',
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      orderId: z.string().describe('Order ID whose fills to fetch.'),
      symbol: z.string().describe('Trading pair the order belongs to, e.g. "BTC/USDT"'),
      since: z.number().int().optional().describe('Start time in Unix ms.'),
      limit: z.number().int().min(1).max(1000).optional().describe('Max results.'),
    },
    async ({ exchange, orderId, symbol, since, limit }) => {
      try {
        const trades = await registry.get(exchange).getOrderTrades({ exchange, orderId, symbol, since, limit });
        return ok({ exchange, orderId, symbol, count: trades.length, trades });
      } catch (e) {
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

  // ─── edit_order ─────────────────────────────────────────────────────────────
  server.tool(
    'edit_order',
    [
      'Modify an existing open order (price and/or amount).',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      orderId: z.string().describe('Order ID to modify.'),
      symbol: z.string().describe('Trading pair, e.g. "BTC/USDT"'),
      type: z.enum(['market', 'limit', 'stop_limit', 'stop_market']).describe('Order type.'),
      side: z.enum(['buy', 'sell']).describe('Order side.'),
      amount: z.number().positive().describe('New quantity in base currency.'),
      price: z.number().positive().optional().describe('New limit price.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, orderId, symbol, type, side, amount, price, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('edit_order');

        const challenge = confirmationGuard.intercept(
          { tool: 'edit_order', exchange, symbol, orderId, side, amount, price },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const order = await registry.get(exchange).editOrder({ exchange, orderId, symbol, type, side, amount, price });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'edit_order',
          exchange,
          mode: registry.get(exchange).mode,
          params: { orderId, symbol, type, side, amount, price },
          result: { status: order.status },
        });

        return ok(order);
      } catch (e) {
        logger.error({ exchange, orderId, symbol, error: String(e) }, 'edit_order failed');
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

  // ─── set_leverage ───────────────────────────────────────────────────────────
  server.tool(
    'set_leverage',
    [
      'Set the leverage multiplier for a futures symbol.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      leverage: z.number().int().min(1).max(125).describe('Leverage multiplier, e.g. 10 for 10x.'),
      symbol: z.string().optional().describe('Futures symbol. Required on Binance.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, leverage, symbol, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('set_leverage');

        const challenge = confirmationGuard.intercept(
          { tool: 'set_leverage', exchange, symbol, amount: leverage },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).setLeverage({ exchange, leverage, symbol });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'set_leverage',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, leverage },
          result: { leverage, symbol, raw: result },
        });

        return ok({ exchange, symbol, leverage, result });
      } catch (e) {
        logger.error({ exchange, symbol, leverage, error: String(e) }, 'set_leverage failed');
        return errorResponse(e);
      }
    },
  );

  // ─── set_margin_mode ────────────────────────────────────────────────────────
  server.tool(
    'set_margin_mode',
    [
      'Switch between cross and isolated margin mode for a futures symbol.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
      'Re-call with that token within 30 seconds to execute.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      marginMode: z.enum(['cross', 'isolated']).describe('Margin mode to set.'),
      symbol: z.string().optional().describe('Futures symbol. Required on Binance.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, marginMode, symbol, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('set_margin_mode');

        const challenge = confirmationGuard.intercept(
          { tool: 'set_margin_mode', exchange, symbol },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).setMarginMode({ exchange, marginMode, symbol });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'set_margin_mode',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, marginMode },
          result: { marginMode, symbol, raw: result },
        });

        return ok({ exchange, symbol, marginMode, result });
      } catch (e) {
        logger.error({ exchange, symbol, marginMode, error: String(e) }, 'set_margin_mode failed');
        return errorResponse(e);
      }
    },
  );

  // ─── set_position_mode ──────────────────────────────────────────────────────
  server.tool(
    'set_position_mode',
    [
      'Switch between one-way mode and hedge (dual) mode for futures.',
      'Hedge mode allows simultaneous long and short positions on the same symbol.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      hedged: z.boolean().describe('true = hedge/dual mode, false = one-way mode.'),
      symbol: z.string().optional().describe('Symbol (not required on Binance — applies account-wide).'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, hedged, symbol, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('set_position_mode');

        const challenge = confirmationGuard.intercept(
          { tool: 'set_position_mode', exchange, symbol },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).setPositionMode(hedged, symbol);

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'set_position_mode',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, hedged },
          result: { hedged, symbol, raw: result },
        });

        return ok({ exchange, symbol, hedged, result });
      } catch (e) {
        logger.error({ exchange, hedged, error: String(e) }, 'set_position_mode failed');
        return errorResponse(e);
      }
    },
  );

  // ─── add_margin ─────────────────────────────────────────────────────────────
  server.tool(
    'add_margin',
    [
      'Add collateral to an isolated margin futures position to reduce liquidation risk.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
      amount: z.number().positive().describe('Amount of margin to add.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, symbol, amount, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('add_margin');

        const challenge = confirmationGuard.intercept(
          { tool: 'add_margin', exchange, symbol, amount },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).addMargin({ exchange, symbol, amount });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'add_margin',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, amount },
          result: { symbol, amount, status: result.status },
        });

        return ok(result);
      } catch (e) {
        logger.error({ exchange, symbol, amount, error: String(e) }, 'add_margin failed');
        return errorResponse(e);
      }
    },
  );

  // ─── reduce_margin ──────────────────────────────────────────────────────────
  server.tool(
    'reduce_margin',
    [
      'Remove collateral from an isolated margin futures position.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      symbol: z.string().describe('Futures symbol, e.g. "BTC/USDT:USDT"'),
      amount: z.number().positive().describe('Amount of margin to remove.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, symbol, amount, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('reduce_margin');

        const challenge = confirmationGuard.intercept(
          { tool: 'reduce_margin', exchange, symbol, amount },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).reduceMargin({ exchange, symbol, amount });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'reduce_margin',
          exchange,
          mode: registry.get(exchange).mode,
          params: { symbol, amount },
          result: { symbol, amount, status: result.status },
        });

        return ok(result);
      } catch (e) {
        logger.error({ exchange, symbol, amount, error: String(e) }, 'reduce_margin failed');
        return errorResponse(e);
      }
    },
  );

  // ─── create_convert_trade ───────────────────────────────────────────────────
  server.tool(
    'create_convert_trade',
    [
      'Execute a currency conversion using a previously obtained quote ID.',
      'Call get_convert_quote first to obtain the ID and confirm the rate.',
      'When CONFIRM_DESTRUCTIVE_ACTIONS is enabled, the first call returns a confirmationToken.',
    ].join(' '),
    {
      exchange: z.string().describe('Exchange ID, e.g. "binance"'),
      id: z.string().describe('Quote ID returned by get_convert_quote.'),
      fromCode: z.string().describe('Source currency, e.g. "BTC"'),
      toCode: z.string().describe('Target currency, e.g. "USDT"'),
      amount: z.number().positive().optional().describe('Amount to convert.'),
      confirmationToken: z.string().optional().describe('Token from the first call.'),
    },
    async ({ exchange, id, fromCode, toCode, amount, confirmationToken }) => {
      try {
        readOnlyGuard.assertWriteAllowed('create_convert_trade');

        const challenge = confirmationGuard.intercept(
          { tool: 'create_convert_trade', exchange, symbol: `${fromCode}→${toCode}`, amount },
          confirmationToken,
        );
        if (challenge) return ok(challenge);

        const result = await binance(exchange).createConvertTrade({ exchange, id, fromCode, toCode, amount });

        auditLogger.log({
          timestamp: new Date().toISOString(),
          tool: 'create_convert_trade',
          exchange,
          mode: registry.get(exchange).mode,
          params: { id, fromCode, toCode, amount },
          result: { conversionId: result.id },
        });

        return ok(result);
      } catch (e) {
        logger.error({ exchange, id, fromCode, toCode, error: String(e) }, 'create_convert_trade failed');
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
    'List all available MCP tools and their restrictions for a given exchange and mode.',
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
          'list_exchanges', 'list_symbols', 'ping_exchange', 'get_capabilities',
          'get_ticker', 'get_tickers', 'get_mark_price', 'get_mark_prices', 'get_bids_asks',
          'get_orderbook', 'get_ohlcv',
          'get_funding_rate', 'get_funding_rates', 'get_funding_rate_history',
          'get_open_interest', 'get_open_interest_history', 'get_long_short_ratio_history',
          'get_balances', 'get_positions', 'get_position',
          'get_funding_history', 'get_my_liquidations',
          'get_position_mode', 'get_leverage', 'get_leverages', 'get_leverage_tiers',
          'get_margin_mode', 'get_margin_modes', 'get_margin_adjustment_history',
          'get_adl_rank', 'get_positions_adl_rank',
          'get_greeks', 'get_all_greeks', 'get_option',
          'get_settlement_history', 'get_my_settlement_history',
          'get_ledger', 'get_ledger_entry',
          'get_trading_fee', 'get_trading_fees',
          'get_convert_quote', 'get_convert_trade', 'get_convert_history',
          'get_open_orders', 'get_order_history', 'get_closed_orders', 'get_canceled_orders',
          'get_order', 'get_order_trades', 'get_trades',
        ] as const;

        const WRITE_TOOLS = [
          'create_order', 'edit_order', 'cancel_order', 'cancel_all_orders',
          'set_leverage', 'set_margin_mode', 'set_position_mode',
          'add_margin', 'reduce_margin',
          'create_convert_trade',
        ] as const;

        const TOOL_NOTES: Record<string, string> = {
          get_order_history: 'symbol required; since+until range ≤ 24h (Binance limitation)',
          get_closed_orders: 'since+until range ≤ 24h (Binance limitation)',
          get_trades: 'symbol required; since+until range ≤ 24h (Binance limitation)',
          cancel_all_orders: 'symbol required — cannot cancel across all symbols at once (Binance limitation)',
          create_order: 'supported types: market, limit, stop_limit, stop_market',
          get_open_orders: 'filterable by symbol, side, type',
          create_convert_trade: 'requires a quote ID from get_convert_quote',
          set_position_mode: 'applies account-wide on Binance, not per-symbol',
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
    // meta
    'list_exchanges', 'list_symbols', 'ping_exchange', 'get_capabilities',
    // market data
    'get_ticker', 'get_tickers', 'get_mark_price', 'get_mark_prices', 'get_bids_asks',
    'get_orderbook', 'get_ohlcv',
    // funding / derivatives market data
    'get_funding_rate', 'get_funding_rates', 'get_funding_rate_history',
    'get_open_interest', 'get_open_interest_history', 'get_long_short_ratio_history',
    // account
    'get_balances', 'get_positions', 'get_position',
    'get_funding_history', 'get_my_liquidations',
    // leverage & margin (read)
    'get_position_mode', 'get_leverage', 'get_leverages', 'get_leverage_tiers',
    'get_margin_mode', 'get_margin_modes', 'get_margin_adjustment_history',
    // adl
    'get_adl_rank', 'get_positions_adl_rank',
    // options
    'get_greeks', 'get_all_greeks', 'get_option',
    'get_settlement_history', 'get_my_settlement_history',
    // ledger & fees
    'get_ledger', 'get_ledger_entry', 'get_trading_fee', 'get_trading_fees',
    // conversions (read)
    'get_convert_quote', 'get_convert_trade', 'get_convert_history',
    // orders & trades (read)
    'get_open_orders', 'get_order_history', 'get_closed_orders', 'get_canceled_orders',
    'get_order', 'get_order_trades', 'get_trades',
    // write — orders
    'create_order', 'edit_order', 'cancel_order', 'cancel_all_orders',
    // write — leverage & margin
    'set_leverage', 'set_margin_mode', 'set_position_mode', 'add_margin', 'reduce_margin',
    // write — conversions
    'create_convert_trade',
  ];
  logger.info({ toolCount: tools.length, tools }, 'MCP tools registered');

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('MCP server listening on stdio');
}
