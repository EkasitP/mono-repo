import { describe, it, expect, afterEach, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '../test/utils';
import { useProducts, useRecommendations, usePlaceOrder } from './queries';

function wrap() {
  const client = makeQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { Wrapper, client };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('query hooks', () => {
  it('useProducts fetches GET /api/products', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse([{ id: 'p1', name: 'Widget' }]));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => useProducts(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 'p1', name: 'Widget' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/products');
  });

  it('useRecommendations fetches GET /api/recommendations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => useRecommendations(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/recommendations');
  });

  it('usePlaceOrder POSTs items to /api/orders', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => usePlaceOrder(), { wrapper: Wrapper });

    await result.current.mutateAsync({ items: [{ productId: 'p1', quantity: 2 }] });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/orders');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });
});
