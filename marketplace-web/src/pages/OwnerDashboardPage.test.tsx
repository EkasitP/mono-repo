import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { OwnerDashboardPage } from './OwnerDashboardPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

function loginOwner() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem(
    'mw_user',
    JSON.stringify({ id: 'o1', email: 'o@acme.dev', name: 'Owner', role: 'STORE_OWNER', storeId: 's1' }),
  );
}

const ownProduct = {
  id: 'p1',
  name: 'Widget',
  description: 'mine',
  storeId: 's1',
  createdAt: 'x',
  price: 9.99,
  stock: 100,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};
const otherProduct = { ...ownProduct, id: 'p2', name: 'NotMine', storeId: 's2' };

describe('OwnerDashboardPage', () => {
  it('shows only the owner own-store products', async () => {
    loginOwner();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) =>
        url === '/api/products'
          ? Promise.resolve(jsonResponse([ownProduct, otherProduct]))
          : Promise.resolve(jsonResponse([])),
      ),
    );
    renderWithProviders(<OwnerDashboardPage />);
    expect(await screen.findByText('Widget')).toBeInTheDocument();
    expect(screen.queryByText('NotMine')).not.toBeInTheDocument();
  });

  it('creates a product via POST /products', async () => {
    loginOwner();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/products' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse({ id: 'p9', name: 'New', description: '', storeId: 's1', createdAt: 'x' }, 201),
        );
      }
      if (url === '/api/products') return Promise.resolve(jsonResponse([ownProduct]));
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<OwnerDashboardPage />);
    await screen.findByText('Widget');
    await userEvent.type(screen.getByLabelText(/new product name/i), 'New Gadget');
    await userEvent.click(screen.getByRole('button', { name: /add product/i }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        (c) => c[0] === '/api/products' && c[1]?.method === 'POST',
      );
      expect(postCall).toBeTruthy();
      expect(JSON.parse(postCall![1].body)).toMatchObject({ name: 'New Gadget' });
    });
  });

  it('renders the store order count from GET /stores/:id/orders', async () => {
    loginOwner();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url === '/api/products') return Promise.resolve(jsonResponse([ownProduct]));
        if (url === '/api/stores/s1/orders') {
          return Promise.resolve(
            jsonResponse([{ id: 'o1', userId: 'u1', createdAt: 'x', items: [] }]),
          );
        }
        return Promise.resolve(jsonResponse([]));
      }),
    );
    renderWithProviders(<OwnerDashboardPage />);
    expect(await screen.findByText(/1 order/i)).toBeInTheDocument();
  });
});
