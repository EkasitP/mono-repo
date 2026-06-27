import { vi } from 'vitest';

// Deterministic WebSocket stand-in for voice tests. jsdom's WebSocket would try a
// real connection; this one lets the test drive open/message/close by hand.
//
// Implemented as a FUNCTION constructor (not a class) on purpose: React/vitest
// teardown can invoke the global WebSocket reference without `new`, and a class
// throws "cannot be invoked without 'new'" in that case. A function tolerates both.

export interface MockWebSocketInstance {
  url: string;
  binaryType: string;
  readyState: number;
  sent: Array<string | ArrayBuffer>;
  onopen: ((e?: unknown) => void) | null;
  onclose: ((e?: unknown) => void) | null;
  onerror: ((e?: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  send(data: string | ArrayBuffer): void;
  close(): void;
  // test drivers
  open(): void;
  emit(message: unknown): void;
  emitBinary(buffer: ArrayBuffer): void;
}

interface MockWebSocketCtor {
  (url: string): MockWebSocketInstance;
  new (url: string): MockWebSocketInstance;
  CONNECTING: number;
  OPEN: number;
  CLOSING: number;
  CLOSED: number;
  instances: MockWebSocketInstance[];
  last(): MockWebSocketInstance;
  prototype: MockWebSocketInstance;
}

export const MockWebSocket = function (this: MockWebSocketInstance | void, url: string): MockWebSocketInstance {
  const self = (this && this instanceof MockWebSocket
    ? this
    : Object.create(MockWebSocket.prototype)) as MockWebSocketInstance;
  self.url = url;
  self.binaryType = 'blob';
  self.readyState = MockWebSocket.CONNECTING;
  self.sent = [];
  self.onopen = null;
  self.onclose = null;
  self.onerror = null;
  self.onmessage = null;
  MockWebSocket.instances.push(self);
  return self;
} as unknown as MockWebSocketCtor;

MockWebSocket.CONNECTING = 0;
MockWebSocket.OPEN = 1;
MockWebSocket.CLOSING = 2;
MockWebSocket.CLOSED = 3;
MockWebSocket.instances = [];
MockWebSocket.last = () => MockWebSocket.instances[MockWebSocket.instances.length - 1];

MockWebSocket.prototype.send = function (this: MockWebSocketInstance, data: string | ArrayBuffer) {
  this.sent.push(data);
};
MockWebSocket.prototype.close = function (this: MockWebSocketInstance) {
  this.readyState = MockWebSocket.CLOSED;
  this.onclose?.();
};
MockWebSocket.prototype.open = function (this: MockWebSocketInstance) {
  this.readyState = MockWebSocket.OPEN;
  this.onopen?.();
};
MockWebSocket.prototype.emit = function (this: MockWebSocketInstance, message: unknown) {
  this.onmessage?.({ data: JSON.stringify(message) });
};
MockWebSocket.prototype.emitBinary = function (this: MockWebSocketInstance, buffer: ArrayBuffer) {
  this.onmessage?.({ data: buffer });
};

export function installMockWebSocket(): MockWebSocketCtor {
  MockWebSocket.instances = [];
  vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
  return MockWebSocket;
}
