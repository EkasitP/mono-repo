import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProductDetailPage } from './ProductDetailPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

const product = {
  id: 'p1',
  name: 'Widget',
  description: 'A fine widget',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 10,
  stock: 3,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function loginCustomer() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem(
    'mw_user',
    JSON.stringify({ id: 'u1', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }),
  );
}

function tree() {
  return (
    <Routes>
      <Route path="/products/:id" element={<ProductDetailPage />} />
    </Routes>
  );
}

describe('ProductDetailPage', () => {
  it('renders product detail from GET /products/:id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    expect(await screen.findByRole('heading', { name: 'Widget' })).toBeInTheDocument();
    expect(screen.getByText('A fine widget')).toBeInTheDocument();
  });

  it('hides the order form for anonymous visitors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    expect(screen.queryByRole('button', { name: /place order/i })).not.toBeInTheDocument();
    expect(screen.getByText(/log in to order/i)).toBeInTheDocument();
  });

  it('lets a CUSTOMER place an order and shows confirmation', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/products/p1' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse(product));
      }
      if (url === '/api/orders' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            { id: 'o1', userId: 'u1', total: '20.00', createdAt: 'x', items: [] },
            201,
          ),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });

    const qty = screen.getByLabelText(/quantity/i);
    await userEvent.clear(qty);
    await userEvent.type(qty, '2');
    await userEvent.click(screen.getByRole('button', { name: /place order/i }));

    await waitFor(() => expect(screen.getByText(/order placed/i)).toBeInTheDocument());
    const orderCall = fetchMock.mock.calls.find((c) => c[0] === '/api/orders');
    expect(JSON.parse(orderCall![1].body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });

  it('surfaces a 409 insufficient-stock error from the gateway', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/products/p1' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse(product));
      }
      if (url === '/api/orders' && init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ error: 'insufficient stock for p1' }, 409));
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    await userEvent.click(screen.getByRole('button', { name: /place order/i }));

    expect(await screen.findByText(/insufficient stock/i)).toBeInTheDocument();
  });
});
