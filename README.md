# crypto-mcp

A multi-exchange MCP (Model Context Protocol) server for cryptocurrency trading and market data. Allows AI agents (Claude, GPT, Gemini, etc.) to query balances, analyze markets, manage orders, and operate across multiple exchanges from a single interface.

> **Status:** 🚧 Under active development — Phase 0 complete, Phase 1 in progress.

## What it does

- **Exchange-agnostic**: The AI agent doesn't know (or care) if it's talking to Binance or Kraken — it only sees tools and domain types
- **Multi-exchange**: Query balances across all configured exchanges in a single call
- **Safe by default**: Read-only mode, confirmation guards for destructive actions, per-order size limits
- **Testnet-first**: All adapters support testnet before live trading

## Supported exchanges

| Exchange | Testnet | Live | Spot | Futures |
|----------|---------|------|------|---------|
| Binance  | ✅ | 🔜 | ✅ | 🔜 |
| Kraken   | 🔜 | 🔜 | 🔜 | 🔜 |
| Bybit    | 🔜 | 🔜 | 🔜 | 🔜 |

## Quickstart

### Prerequisites

- Node.js 22+
- A Binance testnet account (login with GitHub at `testnet.binance.vision`)

### 1. Clone and install

```bash
git clone https://github.com/youruser/crypto-mcp.git
cd crypto-mcp
npm install
```

### 2. Configure

```bash
cp .env.example .env
```

Edit `.env` with your testnet API keys:

```bash
BINANCE_ENABLED=true
BINANCE_MODE=testnet
BINANCE_API_KEY=your_testnet_key
BINANCE_API_SECRET=your_testnet_secret
```

### 3. Run

```bash
npm run dev
```

### 4. Connect to Claude Desktop

Add to your Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "crypto-mcp": {
      "command": "node",
      "args": ["/path/to/crypto-mcp/dist/index.js"],
      "env": {
        "BINANCE_ENABLED": "true",
        "BINANCE_MODE": "testnet",
        "BINANCE_API_KEY": "your_key",
        "BINANCE_API_SECRET": "your_secret"
      }
    }
  }
}
```

## Environment variables

See [`.env.example`](.env.example) for the full reference with documentation.

## Architecture

Hexagonal architecture (Ports & Adapters):

```
MCP Transport → MCP Server → Domain Modules → IExchangeAdapter ← Adapters
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for a detailed walkthrough.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT
