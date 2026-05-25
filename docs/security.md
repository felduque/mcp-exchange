# Security model

crypto-mcp treats every operation involving real money as a first-class security concern. This document explains the layers of protection applied at runtime.

## Layers

```
Request → ReadOnlyGuard → ConfirmationGuard → OrderGuard → Adapter → Exchange
```

All guards run before the adapter is called. A failure at any layer aborts the operation.

---

## ReadOnlyGuard

**Config:** `READ_ONLY_MODE=true|false`

When enabled, all write tools (`create_order`, `cancel_order`, `cancel_all_orders`, `close_position`) throw `ReadOnlyModeError` immediately. Read tools (`get_ticker`, `get_balances`, etc.) are unaffected.

Use this for: market analysis, dashboards, demos, development.

---

## ConfirmationGuard

**Config:** `CONFIRM_DESTRUCTIVE_ACTIONS=true|false`

Implements a two-step confirmation flow for destructive actions.

**Flow:**

1. Agent calls a destructive tool (e.g., `create_order`)
2. Guard intercepts and returns `ConfirmationRequired`:
   ```json
   {
     "requiresConfirmation": true,
     "summary": "Action: create_order | Exchange: binance | Symbol: BTC/USDT | Side: buy | Amount: 0.001 | Estimated value: ~$50.00 USD",
     "confirmationToken": "uuid-v4",
     "expiresAt": "2025-01-15T10:30:30.000Z"
   }
   ```
3. Agent shows the summary to the user and asks for confirmation
4. User confirms
5. Agent calls the same tool again with `confirmationToken` in the params
6. Guard validates: token exists, not expired, matches original action
7. Operation executes

**Token rules:**
- Tokens expire in 30 seconds
- Tokens are single-use: using a token invalidates it immediately
- Tokens are bound to a specific `tool` + `exchange` pair — cannot be reused for a different action

---

## OrderGuard

**Config:** `MAX_ORDER_SIZE_USD`, `MAX_DAILY_ORDERS`, `ALLOWED_SYMBOLS`

Validates order parameters before creation:

| Check | Behavior |
|-------|----------|
| `MAX_ORDER_SIZE_USD=1000` | Rejects orders where estimated USD value > 1000. Set to 0 to disable. |
| `MAX_DAILY_ORDERS=50` | Tracks orders per exchange per day. Set to 0 to disable. |
| `ALLOWED_SYMBOLS=BTC/USDT,ETH/USDT` | Rejects symbols not in the list. Empty = all symbols allowed. |

---

## AuditLogger

Every destructive action that completes successfully is logged as a structured audit entry:

```json
{
  "audit": true,
  "timestamp": "2025-01-15T10:30:00.000Z",
  "tool": "create_order",
  "exchange": "binance",
  "mode": "testnet",
  "params": { "symbol": "BTC/USDT", "side": "buy", "amount": 0.001 },
  "result": { "orderId": "12345678", "status": "open" }
}
```

Fields that are never logged: `apiKey`, `apiSecret`, `secret`, `password`, `token`, `confirmationToken`, `authorization`.

---

## Recommended configurations

| Scenario | Settings |
|----------|----------|
| Development / analysis | `READ_ONLY_MODE=true` |
| Testnet automation | `READ_ONLY_MODE=false`, `CONFIRM_DESTRUCTIVE_ACTIONS=false`, `MAX_ORDER_SIZE_USD=100` |
| Live trading | `READ_ONLY_MODE=false`, `CONFIRM_DESTRUCTIVE_ACTIONS=true`, `MAX_ORDER_SIZE_USD=1000`, `ALLOWED_SYMBOLS=BTC/USDT,ETH/USDT` |
