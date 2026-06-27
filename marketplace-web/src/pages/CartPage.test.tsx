import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { CartPage } from './CartPage';
import { useCart } from '../cart/CartContext';
import type { Product } from '../lib/types';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const prod: Product = {
  id: 'p1',
  name: 'Coffee Beans',
  description: null,
  storeId: 's1',
  createdAt: 'x',
  price: 10,
  stock: 5,
  ratingAvg: null,
  ratingCount: 0,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function loginCustomer() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem('mw_user', JSON.stringify({ id: 'u1', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }));
}

function Seed() {
  const { add } = useCart();
  return <button onClick={() => add(prod, 2)}>seed</button>;
}

function tree() {
  return (
    <Routes>
      <Route path="/cart" element={<><Seed /><CartPage /></>} />
      <Route path="/orders" element={<p>orders page</p>} />
    </Routes>
  );
}

describe('CartPage', () => {
  it('shows an empty state when the cart is empty', () => {
    renderWithProviders(tree(), { route: '/cart' });
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('lists line items and subtotal', async () => {
    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    expect(screen.getByText('Coffee Beans')).toBeInTheDocument();
    expect(screen.getByText(/\$20\.00/)).toBeInTheDocument(); // 2 x $10 subtotal
  });

  it('checks out: POSTs combined items, clears, navigates to /orders', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1', userId: 'u1', total: '20.00', createdAt: 'x', items: [] }, 201));
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    await userEvent.click(screen.getByRole('button', { name: /checkout/i }));

    await waitFor(() => expect(screen.getByText('orders page')).toBeInTheDocument());
    const orderCall = fetchMock.mock.calls.find((c) => c[0] === '/api/orders');
    expect(JSON.parse(orderCall![1].body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });

  it('prompts non-customers to log in to check out', async () => {
    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    expect(screen.getByText(/log in as a customer/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /checkout/i })).not.toBeInTheDocument();
  });
});
