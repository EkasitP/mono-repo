import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { AdminPage } from './AdminPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

function loginAdmin() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem(
    'mw_user',
    JSON.stringify({ id: 'a', email: 'a@x.dev', name: 'Admin', role: 'ADMIN', storeId: null }),
  );
}

describe('AdminPage', () => {
  it('lists stores from GET /stores', async () => {
    loginAdmin();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse([{ id: 's1', name: 'Acme', slug: 'acme', description: 'first' }]),
      ),
    );
    renderWithProviders(<AdminPage />);
    expect(await screen.findByText('Acme')).toBeInTheDocument();
  });

  it('creates a store + owner via POST /stores', async () => {
    loginAdmin();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/stores' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({ store: { id: 's9' }, owner: { id: 'o9', email: 'o@new.dev' } }, 201),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<AdminPage />);
    await userEvent.type(screen.getByLabelText(/store name/i), 'Globex');
    await userEvent.type(screen.getByLabelText(/slug/i), 'globex');
    await userEvent.type(screen.getByLabelText(/owner name/i), 'Hank');
    await userEvent.type(screen.getByLabelText(/owner email/i), 'hank@globex.dev');
    await userEvent.type(screen.getByLabelText(/owner password/i), 'password123');
    await userEvent.click(screen.getByRole('button', { name: /create store/i }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        (c) => c[0] === '/api/stores' && c[1]?.method === 'POST',
      );
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall![1].body);
      expect(body).toEqual({
        name: 'Globex',
        slug: 'globex',
        owner: { name: 'Hank', email: 'hank@globex.dev', password: 'password123' },
      });
      expect(body).not.toHaveProperty('description');
    });
  });
});
