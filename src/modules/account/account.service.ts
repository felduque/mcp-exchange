import type { ExchangeRegistry } from '../../core/exchange.registry.js';
import type { AccountBalances } from '../../core/types.js';

export class AccountService {
  constructor(private readonly registry: ExchangeRegistry) {}

  async getBalances(exchangeId: string): Promise<AccountBalances> {
    return this.registry.get(exchangeId).getBalances();
  }

  async getAllBalances(): Promise<AccountBalances[]> {
    const adapters = this.registry.getAll();
    return Promise.all(adapters.map((a) => a.getBalances()));
  }
}
