# Binance Spot Testnet — Research

> Written before implementing the adapter. Updated as new findings emerge.

## URLs

| Mode | REST base | WebSocket streams | WebSocket API |
|------|-----------|-------------------|---------------|
| **testnet** | `https://testnet.binance.vision` | `wss://stream.testnet.binance.vision/ws` | `wss://ws-api.testnet.binance.vision/ws-api/v3` |
| **live** | `https://api.binance.com` | `wss://stream.binance.com:9443` | `wss://ws-api.binance.com/ws-api/v3` |

All REST endpoints use the path `/api/v3/...`.

## Getting testnet API keys

1. Go to `https://testnet.binance.vision/`
2. Log in with GitHub
3. Click "Generate HMAC_SHA256 Key"
4. Copy API Key and Secret immediately — secret is shown only once
5. Funds are virtual and automatically assigned (BTC, ETH, USDT, BNB, etc.)

## Testnet vs mainnet — critical differences

| Feature | Testnet | Live |
|---------|---------|------|
| `/api/*` endpoints | ✅ Available | ✅ Available |
| `/sapi/*` endpoints | ❌ **Not available** | ✅ Available |
| Funds | Virtual (auto-assigned) | Real |
| Data resets | ~Monthly (no advance notice) | Never |
| API keys preserved after reset | ✅ Yes | — |
| Rate limits | Same as production (queryable via exchangeInfo) | Production limits |
| Market data accuracy | May lag production prices | Real-time |

**Consequence:** Any endpoint under `/sapi/*` (withdrawals, deposits, sub-accounts, lending, staking, margin) must throw `TestnetNotSupportedError` when `mode === 'testnet'`. The adapter checks the mode before calling any such endpoint.

## Authentication — HMAC SHA256

1. Build the **total params string**: `queryString` + `requestBody` (concatenated, not separated)
2. Sign with `HMAC-SHA256(secret, totalParams)`
3. Append `&signature=<hex_signature>` to the query string
4. Add header `X-MBX-APIKEY: <apiKey>` to every authenticated request
5. Always include `timestamp` (Unix ms) in params
6. Optional: `recvWindow` (default 5000ms, max 60000ms) — rejects requests outside the window

Note: Binance now recommends Ed25519 over HMAC, but HMAC is supported and what ccxt uses by default.

## Rate limits

Three independent limit types (values from `GET /api/v3/exchangeInfo`):

| Type | Default window | Default limit |
|------|---------------|---------------|
| `REQUEST_WEIGHT` | 1 minute | 6000 |
| `ORDERS` | 1 day | varies |
| `RAW_REQUESTS` | 5 minutes | 300,000 (testnet) |

**Response headers** (check these to avoid 429):
- `X-MBX-USED-WEIGHT-1M` — current IP request weight usage in the 1-minute window
- `X-MBX-ORDER-COUNT-1D` — order count for the day

**HTTP 429** — rate limit exceeded. Includes `Retry-After` header (seconds to wait).
**HTTP 418** — IP banned for repeated 429 violations. Progressive bans: 2min → 3 days.

## Endpoint weights (read-only)

| Endpoint | Weight |
|----------|--------|
| `GET /api/v3/ticker/24hr` (single symbol) | 2 |
| `GET /api/v3/ticker/24hr` (all symbols) | 80 |
| `GET /api/v3/depth` (limit 1–100) | 5 |
| `GET /api/v3/depth` (limit 101–500) | 25 |
| `GET /api/v3/depth` (limit 501–1000) | 50 |
| `GET /api/v3/klines` | 2 |
| `GET /api/v3/account` | 20 |
| `GET /api/v3/openOrders` (with symbol) | 6 |
| `GET /api/v3/openOrders` (all symbols) | 80 |
| `GET /api/v3/exchangeInfo` | 20 |

## Error codes (key ones)

| Code | Name | Meaning |
|------|------|---------|
| -1003 | TOO_MANY_REQUESTS | Rate limit hit → RateLimitError |
| -1007 | TIMEOUT | Backend timeout → NetworkError (retryable) |
| -1021 | INVALID_TIMESTAMP | Timestamp outside recvWindow → retry with fresh timestamp |
| -1100 | ILLEGAL_CHARS | Bad characters in parameter |
| -1121 | INVALID_SYMBOL | Symbol does not exist → SymbolNotFoundError |
| -2010 | NEW_ORDER_REJECTED | Order rejected (various reasons) → ExchangeError |
| -2011 | CANCEL_REJECTED | Cancel rejected (order not found) → OrderNotFoundError |
| -2013 | NO_SUCH_ORDER | Order not found → OrderNotFoundError |
| -2014 | BAD_API_KEY_FMT | API key wrong format → AuthenticationError |
| -2015 | INVALID_API_KEY | API key invalid or IP not whitelisted → AuthenticationError |
| -2019 | INSUFFICIENT_BALANCE | Not enough balance → InsufficientFundsError |

## ccxt integration

ccxt wraps the Binance API and handles HMAC signing automatically.

```typescript
import ccxt from 'ccxt';

const exchange = new ccxt.binance({
  apiKey: 'your_api_key',
  secret: 'your_secret',
  options: { defaultType: 'spot' },
});

exchange.setSandboxMode(true); // switches to testnet.binance.vision
```

ccxt unified methods used:
- `fetchTicker(symbol)` → `GET /api/v3/ticker/24hr`
- `fetchOrderBook(symbol, limit)` → `GET /api/v3/depth`
- `fetchBalance()` → `GET /api/v3/account`
- `fetchOpenOrders(symbol?)` → `GET /api/v3/openOrders`
- `fetchOHLCV(symbol, timeframe)` → `GET /api/v3/klines`
- `fetchMarkets()` → `GET /api/v3/exchangeInfo`

## Trading endpoints

### POST /api/v3/order — Create order
Weight: 1 (+ 1 unfilled order count)

**Required params:** `symbol`, `side` (BUY/SELL), `type`, `timestamp`

**Type-specific required params:**

| Type | Required | Optional |
|------|----------|----------|
| LIMIT | `timeInForce`, `quantity`, `price` | |
| MARKET | `quantity` OR `quoteOrderQty` | |
| STOP_LOSS | `quantity`, `stopPrice` OR `trailingDelta` | |
| STOP_LOSS_LIMIT | `timeInForce`, `quantity`, `price`, `stopPrice` OR `trailingDelta` | |
| TAKE_PROFIT | `quantity`, `stopPrice` OR `trailingDelta` | |
| TAKE_PROFIT_LIMIT | `timeInForce`, `quantity`, `price`, `stopPrice` OR `trailingDelta` | |
| LIMIT_MAKER | `quantity`, `price` | |

**Testnet note:** All order types above are available on testnet. `newOrderRespType` defaults to FULL.

**ccxt mapping:** `createOrder(symbol, type, side, amount, price, params)` — pass `{ stopPrice }` in params for stop orders.

**Dry-run:** `POST /api/v3/order/test` validates params without placing the order. Weight: 1 (or 20 if computeCommissionRates=true).

### DELETE /api/v3/order — Cancel single order
Weight: 1

Requires `symbol` + one of `orderId` | `origClientOrderId`. Returns the cancelled order.

**ccxt mapping:** `cancelOrder(orderId, symbol)` → `DELETE /api/v3/order?symbol=...&orderId=...`

### DELETE /api/v3/openOrders — Cancel all open orders for a symbol
Weight: 1

Requires `symbol`. Returns array of cancelled orders.

**Testnet note:** Available on testnet (it is `/api/` not `/sapi/`).

**ccxt mapping:** `cancelAllOrders(symbol)` → `DELETE /api/v3/openOrders?symbol=...`

### GET /api/v3/order — Query single order
Weight: 4

Requires `symbol` + one of `orderId` | `origClientOrderId`.

**ccxt mapping:** `fetchOrder(orderId, symbol)`

### GET /api/v3/allOrders — Order history
Weight: 20

Requires `symbol`. Max time range: 24 hours (use `startTime`/`endTime`). Limit: max 1000 (default 500).

**ccxt mapping:** `fetchOrders(symbol, since, limit)` — ccxt handles the 24h window pagination.

**Testnet note:** Symbol is always required on Binance. The adapter enforces this.

## Order statuses (Binance → domain mapping)

| Binance | Domain |
|---------|--------|
| NEW | open |
| PARTIALLY_FILLED | partial |
| FILLED | closed |
| CANCELED | canceled |
| EXPIRED | canceled |
| PENDING_CANCEL | open |
| REJECTED | rejected |

## Order filters (from exchangeInfo)

Key filters that affect whether an order is accepted:

| Filter | Description |
|--------|-------------|
| `PRICE_FILTER` | price must be a multiple of `tickSize`, within `minPrice`/`maxPrice` |
| `LOT_SIZE` | quantity between `minQty`/`maxQty`, multiple of `stepSize` |
| `MIN_NOTIONAL` | `price × quantity` must be ≥ `minNotional` (e.g. 10 USDT for BTC/USDT) |
| `MAX_NUM_ORDERS` | max open orders per symbol (usually 200) |
| `MAX_NUM_ALGO_ORDERS` | max pending stop/iceberg orders |

Binance returns `-2010 NEW_ORDER_REJECTED` with a message like "Filter failure: MIN_NOTIONAL" if any filter is violated.

## Two-step confirmation flow (crypto-mcp)

Trading tools require two calls when `CONFIRM_DESTRUCTIVE_ACTIONS=true`:
1. First call without `confirmationToken` → server returns `{ requiresConfirmation: true, confirmationToken, expiresAt, summary }`
2. Second call with the returned `confirmationToken` → order is placed

Token expires in 30 seconds and is single-use.

## Known issues / gotchas

1. **Symbol format**: Binance uses `BTCUSDT` internally; ccxt normalizes to `BTC/USDT`. Always use ccxt's unified format in domain types.
2. **Balance resets**: Testnet balances can disappear after a monthly reset. API keys survive, but virtual funds need to be re-requested from the testnet UI.
3. **Market data lag**: Testnet prices may differ significantly from mainnet. Do not use for price accuracy testing.
4. **Timestamp drift**: Server time (`GET /api/v3/time`) should be synced if the local clock is off by > 1 second. ccxt handles this automatically with `adjustForTimeDifference` option.
5. **No /sapi**: Any attempt to call deposit/withdrawal/margin/lending endpoints will fail with HTTP 404 on testnet. The adapter throws `TestnetNotSupportedError` proactively.
6. **MIN_NOTIONAL on testnet**: Same filters apply on testnet as live. Small test orders (e.g. 0.0001 BTC) may be rejected because price × qty < 10 USDT.
7. **cancelAllOrders requires symbol**: `DELETE /api/v3/openOrders` always requires the `symbol` param. Cannot cancel across all symbols in one call.
8. **getOrderHistory requires symbol**: `GET /api/v3/allOrders` requires `symbol`. The adapter throws ExchangeError if omitted.
