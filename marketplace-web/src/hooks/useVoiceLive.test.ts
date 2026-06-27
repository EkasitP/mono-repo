import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useVoiceLive } from './useVoiceLive';
import { MockWebSocket, installMockWebSocket } from '../test/mockWebSocket';

const card = {
  id: 'p1',
  name: 'Coffee Beans',
  description: 'Dark roast',
  storeId: 's1',
  price: 19.99,
  stock: 5,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

beforeEach(() => installMockWebSocket());
afterEach(() => vi.unstubAllGlobals());

async function connected() {
  const hook = renderHook(() => useVoiceLive());
  await act(async () => {
    void hook.result.current.connect();
  });
  const ws = MockWebSocket.last();
  await act(async () => {
    ws.open();
    ws.emit({ type: 'ready' });
  });
  await waitFor(() => expect(hook.result.current.connected).toBe(true));
  return { hook, ws };
}

describe('useVoiceLive', () => {
  it('connects when the session is ready', async () => {
    const { hook } = await connected();
    expect(hook.result.current.status).toBe('connected');
    expect(hook.result.current.audioSupported).toBe(false); // jsdom
  });

  it('sends typed text and echoes it as a finalized user bubble', async () => {
    const { hook, ws } = await connected();
    act(() => hook.result.current.sendText('แนะนำกาแฟหน่อย'));

    const userMsg = hook.result.current.messages.find((m) => m.role === 'user');
    expect(userMsg?.text).toBe('แนะนำกาแฟหน่อย');
    expect(userMsg?.final).toBe(true);
    expect(ws.sent.some((s) => typeof s === 'string' && s.includes('แนะนำกาแฟ'))).toBe(true);
  });

  it('accumulates assistant transcript deltas and finalizes on turn_complete', async () => {
    const { hook, ws } = await connected();
    act(() => ws.emit({ type: 'assistant_transcript', text: 'สวัสดี', isFinal: false }));
    act(() => ws.emit({ type: 'assistant_transcript', text: 'ค่ะ', isFinal: false }));

    let asst = hook.result.current.messages.find((m) => m.role === 'assistant');
    expect(asst?.text).toBe('สวัสดีค่ะ');
    expect(asst?.final).toBe(false);

    act(() => ws.emit({ type: 'turn_complete' }));
    asst = hook.result.current.messages.find((m) => m.role === 'assistant');
    expect(asst?.final).toBe(true);
  });

  it('exposes products and surfaces errors', async () => {
    const { hook, ws } = await connected();
    act(() => ws.emit({ type: 'products', items: [card] }));
    expect(hook.result.current.products).toHaveLength(1);

    act(() => ws.emit({ type: 'error', code: 'gemini_error', message: 'ระบบขัดข้อง' }));
    expect(hook.result.current.error).toBe('ระบบขัดข้อง');
    expect(hook.result.current.status).toBe('error');
  });
});
