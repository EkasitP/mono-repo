import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pricing client', () => {
  it('returns price on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1', price: 9.99 }), { status: 200 }),
    ));
    expect(await getPrice('p1')).toBe(9.99);
  });

  it('returns null on non-200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    expect(await getPrice('p1')).toBeNull();
  });

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await getPrice('p1')).toBeNull();
  });

  it('returns null when price field is malformed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1', price: 'free' }), { status: 200 }),
    ));
    expect(await getPrice('p1')).toBeNull();
  });
});

describe('inventory client', () => {
  it('returns stock on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1', stock: 42 }), { status: 200 }),
    ));
    expect(await getStock('p1')).toBe(42);
  });

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await getStock('p1')).toBeNull();
  });

  it('returns null on non-200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    expect(await getStock('p1')).toBeNull();
  });

  it('returns null when stock field is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1' }), { status: 200 }),
    ));
    expect(await getStock('p1')).toBeNull();
  });
});
