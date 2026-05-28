import type { AccountBalances, Position, Symbol } from '../types.js';

export interface IAccount {
  getBalances(): Promise<AccountBalances>;
  getPositions(symbols?: Symbol[]): Promise<Position[]>;
}
