import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { RegisterPage } from './RegisterPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('RegisterPage', () => {
  it('registers a customer and navigates home', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          token: 'tok.2',
          user: { id: 'u2', email: 'new@x.dev', name: 'New', role: 'CUSTOMER', storeId: null },
        },
        201,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<p>storefront</p>} />
      </Routes>,
      { route: '/register' },
    );

    await userEvent.type(screen.getByLabelText(/name/i), 'New User');
    await userEvent.type(screen.getByLabelText(/email/i), 'new@x.dev');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => expect(screen.getByText('storefront')).toBeInTheDocument());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: 'New User',
      email: 'new@x.dev',
      password: 'password123',
    });
  });

  it('shows error message and does not navigate on 409', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'email already registered' }, 409)),
    );

    renderWithProviders(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<p>storefront</p>} />
      </Routes>,
      { route: '/register' },
    );

    await userEvent.type(screen.getByLabelText(/name/i), 'New User');
    await userEvent.type(screen.getByLabelText(/email/i), 'new@x.dev');
    await userEvent.type(screen.getByLabelText(/password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    await screen.findByText(/email already registered/i);
    expect(screen.queryByText('storefront')).not.toBeInTheDocument();
  });
});
