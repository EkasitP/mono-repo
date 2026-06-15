import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProductDetailPage } from './ProductDetailPage';
import { useCart } from '../cart/CartContext';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const product = {
  id: 'p1', name: 'Widget', description: 'A fine widget', storeId: 's1', createdAt: 'x',
  price: 10, stock: 20, store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function CartCount() {
  const { count } = useCart();
  return <div data-testid="count">{count}</div>;
}

function tree() {
  return (
    <Routes>
      <Route path="/products/:id" element={<><ProductDetailPage /><CartCount /></>} />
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

  it('adds the given quantity to the cart', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    const qty = screen.getByLabelText(/quantity/i);
    await userEvent.clear(qty);
    await userEvent.type(qty, '2');
    await userEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
  });

  it('disables add to cart when out of stock', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...product, stock: 0 })));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeDisabled();
  });

  it('surfaces a load error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'not found' }, 404)));
    renderWithProviders(tree(), { route: '/products/p1' });
    expect(await screen.findByText(/failed to load/i)).toBeInTheDocument();
  });
});
