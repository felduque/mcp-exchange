// ─── Base error ───────────────────────────────────────────────────────────────

export interface ErrorContext {
  [key: string]: unknown;
}

export abstract class CryptoMcpError extends Error {
  abstract readonly code: string;
  abstract readonly retryable: boolean;
  readonly context: ErrorContext;
  readonly exchange?: string;

  constructor(message: string, context: ErrorContext = {}, exchange?: string) {
    super(message);
    this.name = this.constructor.name;
    this.context = context;
    this.exchange = exchange;
  }
}

// ─── Exchange errors ──────────────────────────────────────────────────────────

export class ExchangeError extends CryptoMcpError {
  readonly code = 'EXCHANGE_ERROR';
  readonly retryable = false;
}

export class AuthenticationError extends CryptoMcpError {
  readonly code = 'AUTHENTICATION_ERROR';
  readonly retryable = false;
}

export class RateLimitError extends CryptoMcpError {
  readonly code = 'RATE_LIMIT';
  readonly retryable = true;
  readonly retryAfterMs: number;

  constructor(message: string, retryAfterMs: number, exchange?: string) {
    super(message, { retryAfterMs }, exchange);
    this.retryAfterMs = retryAfterMs;
  }
}

export class InsufficientFundsError extends CryptoMcpError {
  readonly code = 'INSUFFICIENT_FUNDS';
  readonly retryable = false;
}

export class OrderNotFoundError extends CryptoMcpError {
  readonly code = 'ORDER_NOT_FOUND';
  readonly retryable = false;
}

export class SymbolNotFoundError extends CryptoMcpError {
  readonly code = 'SYMBOL_NOT_FOUND';
  readonly retryable = false;
}

export class TestnetNotSupportedError extends CryptoMcpError {
  readonly code = 'TESTNET_NOT_SUPPORTED';
  readonly retryable = false;
}

// ─── Security errors ──────────────────────────────────────────────────────────

export class SecurityError extends CryptoMcpError {
  readonly code = 'SECURITY_ERROR';
  readonly retryable = false;
}

export class ReadOnlyModeError extends CryptoMcpError {
  readonly code = 'READ_ONLY_MODE';
  readonly retryable = false;

  constructor(tool: string) {
    super(`Tool '${tool}' is a write operation and READ_ONLY_MODE is enabled.`, { tool });
  }
}

export class ConfirmationRequiredError extends CryptoMcpError {
  readonly code = 'CONFIRMATION_REQUIRED';
  readonly retryable = false;
}

export class ConfirmationExpiredError extends CryptoMcpError {
  readonly code = 'CONFIRMATION_EXPIRED';
  readonly retryable = false;

  constructor() {
    super('Confirmation token has expired. Please initiate the action again.');
  }
}

export class ConfirmationInvalidError extends CryptoMcpError {
  readonly code = 'CONFIRMATION_INVALID';
  readonly retryable = false;

  constructor(reason: string) {
    super(`Confirmation token is invalid: ${reason}`);
  }
}

export class OrderLimitExceededError extends CryptoMcpError {
  readonly code = 'ORDER_LIMIT_EXCEEDED';
  readonly retryable = false;
}

export class SymbolNotAllowedError extends CryptoMcpError {
  readonly code = 'SYMBOL_NOT_ALLOWED';
  readonly retryable = false;

  constructor(symbol: string, allowedSymbols: string[]) {
    super(`Symbol '${symbol}' is not in the allowed list.`, { symbol, allowedSymbols });
  }
}

// ─── Configuration errors ─────────────────────────────────────────────────────

export class ConfigurationError extends CryptoMcpError {
  readonly code = 'CONFIGURATION_ERROR';
  readonly retryable = false;
}

// ─── Infrastructure errors ────────────────────────────────────────────────────

export class NetworkError extends CryptoMcpError {
  readonly code = 'NETWORK_ERROR';
  readonly retryable = true;
}

export class TimeoutError extends CryptoMcpError {
  readonly code = 'TIMEOUT';
  readonly retryable = true;
}

export class WebSocketError extends CryptoMcpError {
  readonly code = 'WEBSOCKET_ERROR';
  readonly retryable = true;
}

// ─── Registry errors ──────────────────────────────────────────────────────────

export class ExchangeNotFoundError extends CryptoMcpError {
  readonly code = 'EXCHANGE_NOT_FOUND';
  readonly retryable = false;

  constructor(exchangeId: string) {
    super(`Exchange '${exchangeId}' is not registered or not enabled.`, { exchangeId });
  }
}

export class ExchangeAlreadyRegisteredError extends CryptoMcpError {
  readonly code = 'EXCHANGE_ALREADY_REGISTERED';
  readonly retryable = false;

  constructor(exchangeId: string) {
    super(`Exchange '${exchangeId}' is already registered.`, { exchangeId });
  }
}
