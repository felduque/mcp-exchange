import { z } from 'zod';

import { ConfigurationError } from '../core/errors.js';

// Put .default() before .transform() so the default applies to the raw string input
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const boolEnv = (defaultValue: boolean) =>
  z
    .string()
    .default(String(defaultValue))
    .transform((v) => v === 'true');

const ExchangeConfigSchema = z.object({
  enabled: boolEnv(false),
  mode: z.enum(['testnet', 'live']).default('testnet'),
  apiKey: z.string().default(''),
  apiSecret: z.string().default(''),
  cacheTtlMs: z.coerce.number().positive().optional(),
});

const ConfigSchema = z.object({
  // Operation mode
  readOnlyMode: boolEnv(false),
  confirmDestructiveActions: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  // Security
  maxOrderSizeUsd: z.coerce.number().min(0).default(1000),
  maxDailyOrders: z.coerce.number().min(0).default(50),
  allowedSymbols: z
    .string()
    .default('')
    .transform((v) => (v ? v.split(',').map((s) => s.trim()) : [])),

  // Infrastructure
  cacheTtlMs: z.coerce.number().positive().default(5000),
  requestTimeoutMs: z.coerce.number().positive().default(10000),
  wsReconnectDelayMs: z.coerce.number().positive().default(3000),

  // Exchanges
  binance: ExchangeConfigSchema,
  kraken: ExchangeConfigSchema,
  bybit: ExchangeConfigSchema,
});

export type AppConfig = z.infer<typeof ConfigSchema>;
export type ExchangeConfig = z.infer<typeof ExchangeConfigSchema>;

function parseConfig(env: NodeJS.ProcessEnv): AppConfig {
  const raw = {
    readOnlyMode: env['READ_ONLY_MODE'],
    confirmDestructiveActions: env['CONFIRM_DESTRUCTIVE_ACTIONS'],
    logLevel: env['LOG_LEVEL'],
    maxOrderSizeUsd: env['MAX_ORDER_SIZE_USD'],
    maxDailyOrders: env['MAX_DAILY_ORDERS'],
    allowedSymbols: env['ALLOWED_SYMBOLS'] ?? '',
    cacheTtlMs: env['CACHE_TTL_MS'],
    requestTimeoutMs: env['REQUEST_TIMEOUT_MS'],
    wsReconnectDelayMs: env['WS_RECONNECT_DELAY_MS'],
    binance: {
      enabled: env['BINANCE_ENABLED'],
      mode: env['BINANCE_MODE'],
      apiKey: env['BINANCE_API_KEY'],
      apiSecret: env['BINANCE_API_SECRET'],
      cacheTtlMs: env['BINANCE_CACHE_TTL_MS'],
    },
    kraken: {
      enabled: env['KRAKEN_ENABLED'],
      mode: env['KRAKEN_MODE'],
      apiKey: env['KRAKEN_API_KEY'],
      apiSecret: env['KRAKEN_API_SECRET'],
    },
    bybit: {
      enabled: env['BYBIT_ENABLED'],
      mode: env['BYBIT_MODE'],
      apiKey: env['BYBIT_API_KEY'],
      apiSecret: env['BYBIT_API_SECRET'],
    },
  };

  const result = ConfigSchema.safeParse(raw);

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new ConfigurationError(
      `Invalid configuration. Fix the following environment variables:\n${issues}`,
    );
  }

  return result.data;
}

let _config: AppConfig | undefined;

/** Returns the validated application config. Parsed once, cached for the process lifetime. */
export function getConfig(): AppConfig {
  if (!_config) {
    _config = parseConfig(process.env);
  }
  return _config;
}

/** Resets the cached config — for use in tests only. */
export function resetConfig(): void {
  _config = undefined;
}
