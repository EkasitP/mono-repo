import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';

// Give the relay a key so it constructs the (mocked) Gemini client. Hoisted so it
// runs before config.ts is evaluated on import.
vi.hoisted(() => {
  process.env.GEMINI_API_KEY = 'test-key';
});

// Fake Gemini Live session + a captured-callbacks handle so the test can simulate
// server events (audio, transcripts, tool calls) coming back from Gemini.
const sessionMock = {
  sendRealtimeInput: vi.fn(),
  sendToolResponse: vi.fn(async () => {}),
  close: vi.fn(),
};
let capturedCallbacks: {
  onopen?: () => void;
  onmessage?: (m: unknown) => void;
  onerror?: (e: unknown) => void;
  onclose?: () => void;
} | null = null;

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    live = {
      connect: vi.fn(async (opts: { callbacks: typeof capturedCallbacks }) => {
        capturedCallbacks = opts.callbacks;
        Promise.resolve().then(() => capturedCallbacks?.onopen?.());
        return sessionMock;
      }),
    };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', NUMBER: 'NUMBER', ARRAY: 'ARRAY' },
  Modality: { AUDIO: 'AUDIO' },
}));

import { attachVoiceRelay } from '../../src/voice/relay.js';

let server: HttpServer;
let wsUrl: string;

beforeAll(async () => {
  server = createServer();
  attachVoiceRelay(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as AddressInfo).port;
  wsUrl = `ws://127.0.0.1:${port}/voice/live`;
});

afterAll(() => {
  server.close();
});

type Conn = { ws: WebSocket; json: Array<{ type: string; [k: string]: unknown }>; binary: Buffer[] };

function connect(path = '/voice/live'): Promise<Conn> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl.replace('/voice/live', path));
    const json: Conn['json'] = [];
    const binary: Buffer[] = [];
    ws.on('message', (d: Buffer, isBinary: boolean) => {
      if (isBinary) binary.push(d);
      else json.push(JSON.parse(d.toString()));
    });
    ws.on('open', () => resolve({ ws, json, binary }));
    ws.on('error', reject);
  });
}

async function waitFor(predicate: () => boolean, timeout = 1500): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('voice relay', () => {
  it('sends {type:ready} once the Gemini session opens', async () => {
    const { ws, json } = await connect();
    await waitFor(() => json.some((m) => m.type === 'ready'));
    ws.close();
  });

  it('forwards a typed message to Gemini as realtime text', async () => {
    const { ws, json } = await connect();
    await waitFor(() => json.some((m) => m.type === 'ready'));
    sessionMock.sendRealtimeInput.mockClear();

    ws.send(JSON.stringify({ type: 'text', content: 'สวัสดีครับ' }));
    await waitFor(() => sessionMock.sendRealtimeInput.mock.calls.length > 0);
    expect(sessionMock.sendRealtimeInput).toHaveBeenCalledWith({ text: 'สวัสดีครับ' });
    ws.close();
  });

  it('forwards binary mic audio to Gemini as base64 PCM', async () => {
    const { ws, json } = await connect();
    await waitFor(() => json.some((m) => m.type === 'ready'));
    sessionMock.sendRealtimeInput.mockClear();

    ws.send(Buffer.from([0, 1, 2, 3]));
    await waitFor(() => sessionMock.sendRealtimeInput.mock.calls.length > 0);
    expect(sessionMock.sendRealtimeInput).toHaveBeenCalledWith({
      audio: { data: Buffer.from([0, 1, 2, 3]).toString('base64'), mimeType: 'audio/pcm;rate=16000' },
    });
    ws.close();
  });

  it('executes a tool call, side-channels suggestions, and answers Gemini', async () => {
    const { ws, json } = await connect();
    await waitFor(() => json.some((m) => m.type === 'ready'));
    sessionMock.sendToolResponse.mockClear();

    capturedCallbacks?.onmessage?.({
      toolCall: {
        functionCalls: [{ id: 'c1', name: 'propose_cart_items', args: { items: [{ productId: 'p1', quantity: 2 }] } }],
      },
    });

    await waitFor(() => json.some((m) => m.type === 'suggestions'));
    const sug = json.find((m) => m.type === 'suggestions') as { items: unknown[] };
    expect(sug.items).toEqual([{ productId: 'p1', quantity: 2 }]);

    await waitFor(() => sessionMock.sendToolResponse.mock.calls.length > 0);
    expect(sessionMock.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [expect.objectContaining({ id: 'c1', name: 'propose_cart_items' })],
    });
    ws.close();
  });

  it('relays Gemini audio chunks as binary frames and output transcript as text', async () => {
    const { ws, json, binary } = await connect();
    await waitFor(() => json.some((m) => m.type === 'ready'));

    const pcm = Buffer.from([10, 20, 30, 40]);
    capturedCallbacks?.onmessage?.({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { data: pcm.toString('base64') } }] },
        outputTranscription: { text: 'สวัสดีค่ะ' },
        turnComplete: true,
      },
    });

    await waitFor(() => binary.length > 0);
    expect(binary[0].equals(pcm)).toBe(true);
    expect(json.some((m) => m.type === 'assistant_transcript' && m.text === 'สวัสดีค่ะ')).toBe(true);
    await waitFor(() => json.some((m) => m.type === 'turn_complete'));
    ws.close();
  });

  it('accepts the /api-prefixed path too', async () => {
    const { ws, json } = await connect('/api/voice/live');
    await waitFor(() => json.some((m) => m.type === 'ready'));
    ws.close();
  });
});
