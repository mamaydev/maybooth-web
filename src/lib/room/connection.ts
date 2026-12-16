import { isRoomApiError, isTerminalRoomCode } from './errors';
import {
  computeClockOffset,
  medianOffset,
  TIME_SYNC_SAMPLE_DELAY_MS,
  TIME_SYNC_SAMPLES,
  type ClockSample
} from './time';
import {
  isTerminalState,
  type RoomServerMessage
} from './types';

export type RoomConnectionStatus =
  | 'connecting'
  | 'online'
  | 'reconnecting'
  | 'closed';

export interface RoomConnectionOptions {
  roomId: string;
  issueTicket: () => Promise<string>;
  onMessage: (message: RoomServerMessage) => void;
  onStatus?: (status: RoomConnectionStatus) => void;
  onOffset?: (offsetMs: number) => void;
  onFatal?: (error: unknown) => void;
  baseUrl?: string;
  createWebSocket?: (url: string) => WebSocket;
  locationHref?: string;
  now?: () => number;
  sampleDelayMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  onlineTarget?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}

export function buildEventsWebSocketUrl(
  roomId: string,
  ticket: string,
  baseUrl = '',
  locationHref = typeof location !== 'undefined'
    ? location.href
    : 'http://127.0.0.1/'
): string {
  const base = baseUrl
    ? new URL(baseUrl, locationHref)
    : new URL(locationHref);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname = `/api/v1/rooms/${encodeURIComponent(roomId)}/events`;
  base.search = `?ticket=${encodeURIComponent(ticket)}`;
  base.hash = '';
  return base.toString();
}

export class RoomConnection {
  private readonly options: Required<
    Pick<
      RoomConnectionOptions,
      | 'roomId'
      | 'issueTicket'
      | 'onMessage'
      | 'baseUrl'
      | 'locationHref'
      | 'now'
      | 'sampleDelayMs'
      | 'reconnectBaseMs'
      | 'reconnectMaxMs'
    >
  > &
    Omit<
      RoomConnectionOptions,
      | 'roomId'
      | 'issueTicket'
      | 'onMessage'
      | 'baseUrl'
      | 'locationHref'
      | 'now'
      | 'sampleDelayMs'
      | 'reconnectBaseMs'
      | 'reconnectMaxMs'
      | 'createWebSocket'
      | 'onlineTarget'
    > & {
    createWebSocket?: (url: string) => WebSocket;
    onlineTarget?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  };

  private socket: WebSocket | null = null;
  private status: RoomConnectionStatus = 'closed';
  private closed = false;
  private terminal = false;
  private generation = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sampleTimers: Array<ReturnType<typeof setTimeout>> = [];
  private samples: ClockSample[] = [];
  private pendingSync = new Map<string, number>();
  private syncCounter = 0;
  private offsetMs = 0;
  private onlineHandler: (() => void) | null = null;

  constructor(options: RoomConnectionOptions) {
    this.options = {
      ...options,
      baseUrl: options.baseUrl ?? '',
      locationHref:
        options.locationHref ??
        (typeof location !== 'undefined'
          ? location.href
          : 'http://127.0.0.1/'),
      now: options.now ?? (() => Date.now()),
      sampleDelayMs: options.sampleDelayMs ?? TIME_SYNC_SAMPLE_DELAY_MS,
      reconnectBaseMs: options.reconnectBaseMs ?? 500,
      reconnectMaxMs: options.reconnectMaxMs ?? 5000
    };
  }

  start(): void {
    if (!this.closed && this.status !== 'closed') {
      return;
    }
    this.closed = false;
    this.terminal = false;
    this.reconnectAttempt = 0;
    this.attachOnline();
    void this.connect('connecting');
  }

  close(): void {
    this.closed = true;
    this.generation += 1;
    this.clearReconnect();
    this.clearSamples();
    this.detachOnline();
    if (this.socket) {
      const socket = this.socket;
      this.socket = null;
      this.removeSocketHandlers(socket);
      try {
        socket.close(1000, 'client_closed');
      } catch {
        // Socket sudah tertutup.
      }
    }
    this.setStatus('closed');
  }

  getStatus(): RoomConnectionStatus {
    return this.status;
  }

  getOffsetMs(): number {
    return this.offsetMs;
  }

  private setStatus(next: RoomConnectionStatus): void {
    if (this.status === next) {
      return;
    }
    this.status = next;
    this.options.onStatus?.(next);
  }

  private setOffset(next: number): void {
    this.offsetMs = next;
    this.options.onOffset?.(next);
  }

  private attachOnline(): void {
    if (this.onlineHandler || !this.options.onlineTarget) {
      return;
    }
    this.onlineHandler = () => {
      if (
        this.closed ||
        this.terminal ||
        this.status === 'online' ||
        this.status === 'connecting'
      ) {
        return;
      }
      this.clearReconnect();
      this.reconnectAttempt = 0;
      void this.connect('reconnecting');
    };
    this.options.onlineTarget.addEventListener('online', this.onlineHandler);
  }

  private detachOnline(): void {
    if (!this.onlineHandler || !this.options.onlineTarget) {
      return;
    }
    this.options.onlineTarget.removeEventListener('online', this.onlineHandler);
    this.onlineHandler = null;
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearSamples(): void {
    for (const timer of this.sampleTimers) {
      clearTimeout(timer);
    }
    this.sampleTimers = [];
    this.samples = [];
    this.pendingSync.clear();
  }

  private async connect(initialStatus: RoomConnectionStatus): Promise<void> {
    if (this.closed || this.terminal) {
      return;
    }
    const generation = ++this.generation;
    this.setStatus(initialStatus);

    let ticket: string;
    try {
      ticket = await this.options.issueTicket();
    } catch (error) {
      if (generation !== this.generation || this.closed) {
        return;
      }
      if (isRoomApiError(error) && isTerminalRoomCode(error.code)) {
        this.terminal = true;
        this.setStatus('closed');
        this.options.onFatal?.(error);
        return;
      }
      if (isRoomApiError(error) && error.code === 'forbidden') {
        this.terminal = true;
        this.setStatus('closed');
        this.options.onFatal?.(error);
        return;
      }
      this.scheduleReconnect();
      return;
    }
    if (generation !== this.generation || this.closed) {
      return;
    }

    const url = buildEventsWebSocketUrl(
      this.options.roomId,
      ticket,
      this.options.baseUrl,
      this.options.locationHref
    );
    const create =
      this.options.createWebSocket ??
      ((target: string) => new WebSocket(target));
    let socket: WebSocket;
    try {
      socket = create(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    this.attachSocketHandlers(socket, generation);
  }

  private attachSocketHandlers(socket: WebSocket, generation: number): void {
    socket.onmessage = (event: MessageEvent) => {
      if (generation !== this.generation || this.closed) {
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (typeof parsed !== 'object' || parsed === null) {
        return;
      }
      const message = parsed as RoomServerMessage;
      if (message.type === 'time_sync') {
        this.handleTimeSyncReply(message.id, message.server_time_ms);
        return;
      }
      if (message.type === 'snapshot') {
        this.reconnectAttempt = 0;
        this.setStatus('online');
        const snapshotOffset =
          message.snapshot.room.server_time_ms - this.options.now();
        this.setOffset(snapshotOffset);
        this.options.onMessage(message);
        if (isTerminalState(message.snapshot.room.state)) {
          this.terminal = true;
          this.setStatus('closed');
          return;
        }
        this.startTimeSync(generation);
        return;
      }
      if (message.type === 'room.state_changed') {
        this.options.onMessage(message);
        if (isTerminalState(message.state)) {
          this.terminal = true;
          this.clearSamples();
        }
        return;
      }
      this.options.onMessage(message);
    };
    socket.onerror = () => {
      // onclose menangani reconnect; galat detail tidak diekspos.
    };
    socket.onclose = () => {
      if (generation !== this.generation) {
        return;
      }
      if (this.socket === socket) {
        this.socket = null;
      }
      this.clearSamples();
      if (this.closed || this.terminal) {
        this.setStatus('closed');
        return;
      }
      this.scheduleReconnect();
    };
  }

  private removeSocketHandlers(socket: WebSocket): void {
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    socket.onopen = null;
  }

  private scheduleReconnect(): void {
    if (this.closed || this.terminal || this.reconnectTimer !== null) {
      return;
    }
    this.setStatus('reconnecting');
    const delay = Math.min(
      this.options.reconnectMaxMs,
      this.options.reconnectBaseMs * 2 ** this.reconnectAttempt
    );
    this.reconnectAttempt += 1;
    const generation = this.generation;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (generation !== this.generation || this.closed || this.terminal) {
        return;
      }
      void this.connect('reconnecting');
    }, delay);
  }

  private startTimeSync(generation: number): void {
    this.clearSamples();
    for (let index = 0; index < TIME_SYNC_SAMPLES; index += 1) {
      const timer = setTimeout(() => {
        if (generation !== this.generation || this.closed) {
          return;
        }
        this.sendTimeSync();
      }, index * this.options.sampleDelayMs);
      this.sampleTimers.push(timer);
    }
  }

  private sendTimeSync(): void {
    const socket = this.socket;
    if (!socket || socket.readyState !== 1) {
      return;
    }
    this.syncCounter += 1;
    const id = `sync-${this.syncCounter}`;
    const clientTime = this.options.now();
    this.pendingSync.set(id, clientTime);
    try {
      socket.send(
        JSON.stringify({
          type: 'time_sync',
          id,
          client_time_ms: clientTime
        })
      );
    } catch {
      this.pendingSync.delete(id);
    }
  }

  private handleTimeSyncReply(id: string, serverTimeMs: number): void {
    const sent = this.pendingSync.get(id);
    if (sent === undefined) {
      return;
    }
    this.pendingSync.delete(id);
    const received = this.options.now();
    this.samples.push(computeClockOffset(serverTimeMs, sent, received));
    if (this.samples.length >= TIME_SYNC_SAMPLES) {
      this.setOffset(medianOffset(this.samples.slice(-TIME_SYNC_SAMPLES)));
    }
  }
}
