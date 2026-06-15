import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  { id: 'p1', name: 'Coffee Beans', description: null, storeId: 's1', createdAt: 'x', price: 19.99, stock: 5, store: { id: 's1', name: 'Acme', slug: 'acme' } },
  { id: 'p2', name: 'Cordless Drill', description: null, storeId: 's2', createdAt: 'x', price: 89, stock: 14, store: { id: 's2', name: 'Bolt', slug: 'bolt' } },
];

function stubProducts(list: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) =>
      url === '/api/products' ? Promise.resolve(jsonResponse(list)) : Promise.resolve(jsonResponse([])),
    ),
  );
}

describe('StorefrontPage', () => {
  it('renders a grid of products from GET /products', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText('Coffee Beans')).toBeInTheDocument();
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('shows an empty message when there are no products', async () => {
    stubProducts([]);
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/no products/i)).toBeInTheDocument();
  });

  it('shows an error message when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/failed to load products/i)).toBeInTheDocument();
  });

  it('filters by search text (name)', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'drill');
    await waitFor(() => expect(screen.queryByText('Coffee Beans')).not.toBeInTheDocument());
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('filters by store chip', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.click(screen.getByRole('button', { name: 'Bolt' }));
    await waitFor(() => expect(screen.queryByText('Coffee Beans')).not.toBeInTheDocument());
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('shows a no-matches message when search excludes everything', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'zzzzz');
    expect(await screen.findByText(/no matches/i)).toBeInTheDocument();
  });
});
