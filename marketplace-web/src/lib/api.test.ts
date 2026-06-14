import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { apiRequest, TOKEN_KEY } from './api';

describe('apiRequest', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('GETs a JSON body from the /api-prefixed path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: '1' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const data = await apiRequest<Array<{ id: string }>>('/products');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/products');
    expect(init.method).toBe('GET');
    expect(data).toEqual([{ id: '1' }]);
  });

  it('attaches the bearer token when present', async () => {
    localStorage.setItem(TOKEN_KEY, 'abc.def');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/orders');

    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get('Authorization')).toBe('Bearer abc.def');
  });

  it('sends a JSON body for POST', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"id":"o1"}', { status: 201, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/orders', { method: 'POST', body: { items: [] } });

    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ items: [] });
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('throws ApiError with status and server message on non-2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"error":"invalid credentials"}', {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'invalid credentials',
    });
  });

  it('returns undefined for 204 No Content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await apiRequest('/whatever', { method: 'DELETE' });
    expect(out).toBeUndefined();
  });

  it('propagates network errors as-is', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiRequest('/foo')).rejects.toThrow(TypeError);
  });

  it('falls back to a generic message on a non-JSON error body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<html>502</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/x')).rejects.toMatchObject({ name: 'ApiError', status: 502 });
  });
});
