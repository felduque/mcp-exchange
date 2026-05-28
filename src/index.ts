import 'dotenv/config';
import { BinanceAdapter } from './adapters/binance/index.js';
import { ExchangeRegistry } from './core/exchange.registry.js';
import { getConfig } from './infra/config.js';
import { initLogger } from './infra/logger.js';
import { AuditLogger } from './security/audit.logger.js';
import { ConfirmationGuard } from './security/confirmation.guard.js';
import { OrderGuard } from './security/order.guard.js';
import { ReadOnlyGuard } from './security/read-only.guard.js';
import { createMcpServer } from './server/mcp.server.js';

async function main(): Promise<void> {
  const config = getConfig();
  const logger = initLogger(config);

  logger.info('crypto-mcp starting');

  const registry = new ExchangeRegistry();

  if (config.binance.enabled) {
    const adapter = new BinanceAdapter({
      apiKey: config.binance.apiKey,
      apiSecret: config.binance.apiSecret,
      mode: config.binance.mode,
      requestTimeoutMs: config.requestTimeoutMs,
    });
    await adapter.loadTimeDifference();
    registry.register(adapter);
    logger.info({ mode: config.binance.mode }, 'Binance adapter registered');
  }

  if (config.kraken.enabled) {
    logger.warn('Kraken adapter not yet implemented — skipping');
  }

  if (config.bybit.enabled) {
    logger.warn('Bybit adapter not yet implemented — skipping');
  }

  if (registry.size() === 0) {
    logger.error('No exchanges enabled. Set at least BINANCE_ENABLED=true in .env');
    process.exit(1);
  }

  const readOnlyGuard = new ReadOnlyGuard(config.readOnlyMode);
  const confirmationGuard = new ConfirmationGuard(config.confirmDestructiveActions);
  const orderGuard = new OrderGuard({
    maxOrderSizeUsd: config.maxOrderSizeUsd,
    maxDailyOrders: config.maxDailyOrders,
    allowedSymbols: config.allowedSymbols,
  });
  const auditLogger = new AuditLogger(logger);

  if (config.readOnlyMode) {
    logger.warn('READ_ONLY_MODE is enabled — write operations are blocked');
  }
  if (config.confirmDestructiveActions) {
    logger.info('CONFIRM_DESTRUCTIVE_ACTIONS is enabled — trading tools require two-step confirmation');
  }

  await createMcpServer({
    registry,
    readOnlyGuard,
    confirmationGuard,
    orderGuard,
    auditLogger,
    securityConfig: {
      maxOrderSizeUsd: config.maxOrderSizeUsd,
      maxDailyOrders: config.maxDailyOrders,
      allowedSymbols: config.allowedSymbols,
    },
    logger,
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`Fatal error: ${String(err)}\n`);
  process.exit(1);
});
