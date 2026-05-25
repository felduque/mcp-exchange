import type { AccountBalances, Position, Symbol } from '../types.js';

export interface IAccount {
  getBalances(): Promise<AccountBalances>;
  getPositions(symbol?: Symbol): Promise<Position[]>;
}
