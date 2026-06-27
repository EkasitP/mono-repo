import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { Layout } from './Layout';
import { useCart } from '../cart/CartContext';

function login(role: string, name = 'Demo User') {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem('mw_user', JSON.stringify({ id: 'u', email: 'u@x.dev', name, role, storeId: role === 'STORE_OWNER' ? 's1' : null }));
}

function Seed() {
  const { add } = useCart();
  return (
    <button onClick={() => add({ id: 'p1', name: 'P', description: null, storeId: 's1', createdAt: 'x', price: 5, stock: 9, ratingAvg: null, ratingCount: 0, store: { id: 's1', name: 'Acme', slug: 'acme' } })}>
      seed
    </button>
  );
}

function tree() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<><Seed /><p>home content</p></>} />
      </Route>
      <Route path="/login" element={<p>login page</p>} />
    </Routes>
  );
}

describe('Layout', () => {
  it('shows login/register links when logged out', () => {
    renderWithProviders(tree(), { route: '/' });
    expect(screen.getByRole('link', { name: /login/i })).toBeInTheDocument();
    expect(screen.getByText('home content')).toBeInTheDocument();
  });

  it('shows admin link only for ADMIN users', () => {
    login('ADMIN');
    renderWithProviders(tree(), { route: '/' });
    expect(screen.getByRole('link', { name: /admin/i })).toBeInTheDocument();
  });

  it('hides the dashboard link from customers', () => {
    login('CUSTOMER');
    renderWithProviders(tree(), { route: '/' });
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();
  });

  it('shows the cart count and updates when items are added', async () => {
    renderWithProviders(tree(), { route: '/' });
    await userEvent.click(screen.getByText('seed'));
    const cartLink = screen.getByRole('link', { name: /cart/i });
    expect(cartLink).toHaveTextContent('1');
  });

  it('logout clears the token and cart and redirects to /login', async () => {
    login('CUSTOMER');
    renderWithProviders(tree(), { route: '/' });
    await userEvent.click(screen.getByText('seed'));
    await userEvent.click(screen.getByRole('button', { name: /log out/i }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(localStorage.getItem('mw_token')).toBeNull();
    expect(localStorage.getItem('mw_cart')).toMatch(/^\[\]$|^null$|^$/);
  });

  it('hamburger button exists and toggling it does not throw', async () => {
    renderWithProviders(tree(), { route: '/' });
    const hamburger = screen.getByRole('button', { name: /menu/i });
    expect(hamburger).toBeInTheDocument();
    await userEvent.click(hamburger);
    await userEvent.click(hamburger);
  });
});
