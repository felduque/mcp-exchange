import { ExchangeAlreadyRegisteredError, ExchangeNotFoundError } from './errors.js';
import type { IExchangeAdapter } from './interfaces/exchange.interface.js';

/**
 * Central registry for all exchange adapter instances.
 * Modules depend on the registry, never on concrete adapters.
 */
export class ExchangeRegistry {
  private readonly adapters = new Map<string, IExchangeAdapter>();

  register(adapter: IExchangeAdapter): void {
    if (this.adapters.has(adapter.id)) {
      throw new ExchangeAlreadyRegisteredError(adapter.id);
    }
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): IExchangeAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new ExchangeNotFoundError(id);
    return adapter;
  }

  getAll(): IExchangeAdapter[] {
    return Array.from(this.adapters.values());
  }

  listIds(): string[] {
    return Array.from(this.adapters.keys());
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  size(): number {
    return this.adapters.size;
  }
}
