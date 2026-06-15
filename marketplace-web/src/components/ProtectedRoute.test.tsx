import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProtectedRoute } from './ProtectedRoute';

function tree() {
  return (
    <Routes>
      <Route path="/" element={<p>home page</p>} />
      <Route path="/login" element={<p>login page</p>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/orders" element={<p>orders page</p>} />
      </Route>
      <Route element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route path="/admin" element={<p>admin page</p>} />
      </Route>
    </Routes>
  );
}

describe('ProtectedRoute', () => {
  it('redirects unauthenticated users to /login', () => {
    renderWithProviders(tree(), { route: '/orders' });
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  it('renders the child route when authenticated', () => {
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'u1', email: 'o@acme.dev', name: 'O', role: 'STORE_OWNER', storeId: 's1' }),
    );
    renderWithProviders(tree(), { route: '/orders' });
    expect(screen.getByText('orders page')).toBeInTheDocument();
  });

  it('blocks a wrong-role user from a role-guarded route', () => {
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'u1', email: 'o@acme.dev', name: 'O', role: 'STORE_OWNER', storeId: 's1' }),
    );
    renderWithProviders(tree(), { route: '/admin' });
    expect(screen.queryByText('admin page')).not.toBeInTheDocument();
    expect(screen.getByText('home page')).toBeInTheDocument();
  });
});
