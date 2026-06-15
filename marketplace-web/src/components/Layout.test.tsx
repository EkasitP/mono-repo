import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { Layout } from './Layout';

function tree() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<p>home content</p>} />
      </Route>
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
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'a', email: 'a@x.dev', name: 'Admin', role: 'ADMIN', storeId: null }),
    );
    renderWithProviders(tree(), { route: '/' });
    expect(screen.getByRole('link', { name: /admin/i })).toBeInTheDocument();
  });

  it('hides the owner dashboard link from customers', () => {
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'c', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }),
    );
    renderWithProviders(tree(), { route: '/' });
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();
  });

  it('clicking Logout redirects to /login and clears token', async () => {
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'u1', email: 'u@x.dev', name: 'User', role: 'CUSTOMER', storeId: null }),
    );
    const loginTree = (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<p>home content</p>} />
        </Route>
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    );
    renderWithProviders(loginTree, { route: '/' });
    await userEvent.click(screen.getByRole('button', { name: /logout/i }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(localStorage.getItem('mw_token')).toBeNull();
  });
});
