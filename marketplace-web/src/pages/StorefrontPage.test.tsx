import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { StorefrontPage } from './StorefrontPage';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

const products = [
  {
    id: 'p1',
    name: 'Widget',
    description: null,
    storeId: 's1',
    createdAt: '2026-06-14T00:00:00.000Z',
    price: 19.99,
    stock: 5,
    store: { id: 's1', name: 'Acme', slug: 'acme' },
  },
];

describe('StorefrontPage', () => {
  it('renders a grid of products from GET /products', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) =>
        url === '/api/products'
          ? Promise.resolve(jsonResponse(products))
          : Promise.resolve(jsonResponse([])),
      ),
    );

    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText('Widget')).toBeInTheDocument();
  });

  it('shows an empty message when there are no products', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/no products/i)).toBeInTheDocument();
  });

  it('shows an error message when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/failed to load products/i)).toBeInTheDocument();
  });
});
