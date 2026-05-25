import type { IExchangeEndpoints } from '../../core/interfaces/exchange.interface.js';
import type { ExchangeMode } from '../../core/types.js';

const ENDPOINTS: Record<ExchangeMode, IExchangeEndpoints> = {
  live: {
    rest: 'https://api.binance.com',
    ws: 'wss://stream.binance.com:9443',
    wsStream: 'wss://stream.binance.com:9443/ws',
  },
  testnet: {
    rest: 'https://testnet.binance.vision',
    ws: 'wss://stream.testnet.binance.vision',
    wsStream: 'wss://stream.testnet.binance.vision/ws',
  },
};

export function getBinanceEndpoints(mode: ExchangeMode): IExchangeEndpoints {
  return ENDPOINTS[mode];
}
