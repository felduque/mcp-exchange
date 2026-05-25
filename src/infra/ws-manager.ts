import { EventEmitter } from 'node:events';

import { WebSocketError } from '../core/errors.js';

import type { Logger } from './logger.js';

export type WsMessageHandler = (data: unknown) => void;

// Minimal interface so we avoid depending on external ws types before it's installed
interface RawWebSocket {
  on(event: string, listener: (...args: unknown[]) => void): this;
  send(data: string): void;
  close(): void;
  terminate(): void;
}

interface WsConnection {
  url: string;
  ws: RawWebSocket | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  intentionallyClosed: boolean;
  handlers: Set<WsMessageHandler>;
}

export interface WsManagerOptions {
  reconnectDelayMs: number;
  logger: Logger;
}

/**
 * Manages a pool of WebSocket connections with automatic reconnect.
 * Each unique URL gets one shared connection.
 * Requires the 'ws' package to be installed and wired up via setWebSocketFactory.
 */
export class WsManager extends EventEmitter {
  private readonly connections = new Map<string, WsConnection>();
  private readonly options: WsManagerOptions;
  private wsFactory: ((url: string) => RawWebSocket) | null = null;

  constructor(options: WsManagerOptions) {
    super();
    this.options = options;
  }

  /** Provide the WebSocket constructor — allows injecting 'ws' or native WebSocket. */
  setWebSocketFactory(factory: (url: string) => RawWebSocket): void {
    this.wsFactory = factory;
  }

  subscribe(url: string, handler: WsMessageHandler): void {
    let conn = this.connections.get(url);

    if (!conn) {
      conn = {
        url,
        ws: null,
        reconnectTimer: null,
        intentionallyClosed: false,
        handlers: new Set(),
      };
      this.connections.set(url, conn);
      this.connect(conn);
    }

    conn.handlers.add(handler);
  }

  unsubscribe(url: string, handler: WsMessageHandler): void {
    const conn = this.connections.get(url);
    if (!conn) return;
    conn.handlers.delete(handler);
    if (conn.handlers.size === 0) this.close(url);
  }

  close(url: string): void {
    const conn = this.connections.get(url);
    if (!conn) return;

    conn.intentionallyClosed = true;

    if (conn.reconnectTimer) {
      clearTimeout(conn.reconnectTimer);
      conn.reconnectTimer = null;
    }

    conn.ws?.terminate();
    conn.ws = null;
    this.connections.delete(url);
  }

  closeAll(): void {
    for (const url of [...this.connections.keys()]) {
      this.close(url);
    }
  }

  private connect(conn: WsConnection): void {
    if (!this.wsFactory) {
      this.options.logger.warn({ url: conn.url }, 'WsManager: no WebSocket factory set — connection skipped');
      return;
    }

    try {
      const ws = this.wsFactory(conn.url);
      conn.ws = ws;

      ws.on('message', (data: unknown) => {
        for (const handler of conn.handlers) {
          handler(data);
        }
      });

      ws.on('error', (err: unknown) => this.handleError(conn, err));
      ws.on('close', () => {
        if (!conn.intentionallyClosed) this.scheduleReconnect(conn);
      });
    } catch (error) {
      this.handleError(conn, error);
    }
  }

  private handleError(conn: WsConnection, error: unknown): void {
    const wsError = new WebSocketError(
      `WebSocket error on ${conn.url}: ${error instanceof Error ? error.message : String(error)}`,
    );
    this.options.logger.error({ url: conn.url, error: wsError.message }, 'WebSocket error');
    this.emit('error', wsError);

    if (!conn.intentionallyClosed) this.scheduleReconnect(conn);
  }

  private scheduleReconnect(conn: WsConnection): void {
    if (conn.reconnectTimer) return;

    this.options.logger.info(
      { url: conn.url, delayMs: this.options.reconnectDelayMs },
      'Scheduling WebSocket reconnect',
    );

    conn.reconnectTimer = setTimeout(() => {
      conn.reconnectTimer = null;
      if (!conn.intentionallyClosed) this.connect(conn);
    }, this.options.reconnectDelayMs);
  }
}
