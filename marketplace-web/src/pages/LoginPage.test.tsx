import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { LoginPage } from './LoginPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

function tree() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<p>storefront</p>} />
    </Routes>
  );
}

describe('LoginPage', () => {
  it('logs in, stores token, and navigates home', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        token: 'tok.1',
        user: { id: 'u1', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/login' });
    await userEvent.type(screen.getByLabelText(/email/i), 'c@x.dev');
    await userEvent.type(screen.getByLabelText(/password/i), 'customer12345');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));

    await waitFor(() => expect(screen.getByText('storefront')).toBeInTheDocument());
    expect(localStorage.getItem('mw_token')).toBe('tok.1');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/login');
    expect(JSON.parse(init.body)).toEqual({ email: 'c@x.dev', password: 'customer12345' });
  });

  it('shows the server error message on bad credentials', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: 'invalid credentials' }, 401));
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/login' });
    await userEvent.type(screen.getByLabelText(/email/i), 'c@x.dev');
    await userEvent.type(screen.getByLabelText(/password/i), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByText(/invalid credentials/i)).toBeInTheDocument();
    expect(screen.queryByText('storefront')).not.toBeInTheDocument();
  });
});
