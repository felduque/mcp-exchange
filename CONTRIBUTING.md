# Contributing to crypto-mcp

## Development setup

### Prerequisites

- Node.js 22+
- npm 10+

### Install

```bash
git clone https://github.com/youruser/crypto-mcp.git
cd crypto-mcp
npm install
cp .env.example .env
# Edit .env with your testnet keys
```

### Available commands

```bash
npm run dev          # Run in development mode with tsx
npm run build        # Build for production with tsup
npm run typecheck    # TypeScript type checking
npm run lint         # ESLint
npm run lint:fix     # ESLint with auto-fix
npm run format       # Prettier format
npm run format:check # Prettier check
npm test             # Run unit tests
npm run test:watch   # Run unit tests in watch mode
npm run test:coverage # Run with coverage report
```

## Architecture overview

The project uses Hexagonal Architecture (Ports & Adapters):

```
src/
├── adapters/   — Exchange implementations (Binance, Kraken, Bybit)
├── core/       — Domain contracts: interfaces, types, registry, errors
├── modules/    — Domain logic: account, market, trading, analytics
├── infra/      — Technical services: config, logger, cache, rate-limiter
├── security/   — Guards: read-only, confirmation, order limits, audit
└── server/     — MCP server and tool registration
```

**Dependency rule (strict):**
```
server → modules → core ← adapters
infra ← everything (infra never imports from business layers)
```

## Creating a new exchange adapter

1. **Research first** — create `docs/research/<exchange>-testnet.md` before any code:
   - Available endpoints in testnet vs live
   - Authentication format
   - Rate limits
   - Known limitations

2. **Create the folder structure:**
   ```
   src/adapters/<exchange>/
   ├── <exchange>.adapter.ts   # implements IExchangeAdapter
   ├── <exchange>.endpoints.ts # URLs by mode
   ├── <exchange>.mapper.ts    # raw API → domain types
   ├── <exchange>.ws.ts        # WebSocket streams
   └── index.ts
   ```

3. **Implement `IExchangeAdapter`** — see `src/core/interfaces/exchange.interface.ts`

4. **Write integration tests** in `test/integration/adapters/<exchange>.test.ts`

5. **Register the adapter** in `src/adapters/index.ts`

6. **Add to the supported exchanges table** in `README.md`

## Adding a new MCP tool

1. Define the tool in the appropriate module's `*.tools.ts` file
2. Implement the business logic in the module's `*.service.ts` file
3. Register the tool in `src/server/tool.registry.ts`
4. Update `docs/tools.md`
5. Write unit tests

## Commit format

This project uses [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

feat(binance): add testnet support for order endpoints
fix(core): handle rate limit retry correctly
docs(adapters): add guide for creating new exchange adapter
test(trading): add integration tests for cancel order
```

Valid types: `feat`, `fix`, `docs`, `test`, `chore`, `refactor`, `perf`, `ci`

## PR process

1. Fork and create a branch (`feat/my-feature` or `fix/my-bug`)
2. Write tests alongside code
3. Ensure `npm run typecheck`, `npm run lint`, and `npm test` all pass
4. Fill out the PR template completely
5. Request review from a maintainer

## Security guidelines

- All operations with real money pass through security guards — no exceptions
- Never log API keys, secrets, or sensitive data
- When in doubt about whether an action is destructive, treat it as such
- Test all new features against testnet before live
