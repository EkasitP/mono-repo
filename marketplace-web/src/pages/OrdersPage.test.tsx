import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { OrdersPage } from './OrdersPage';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

const orders = [
  {
    id: 'order-12345',
    userId: 'u1',
    total: '29.98',
    createdAt: '2026-06-14T10:00:00.000Z',
    items: [
      { id: 'i1', orderId: 'order-12345', productId: 'p1', storeId: 's1', quantity: 2, unitPrice: '14.99' },
    ],
  },
];

describe('OrdersPage', () => {
  it('lists the user orders with totals', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(orders)));
    renderWithProviders(<OrdersPage />);
    expect(await screen.findByText(/\$29\.98/)).toBeInTheDocument();
    expect(screen.getByText(/2 ×/)).toBeInTheDocument();
  });

  it('shows an empty state when there are no orders', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    renderWithProviders(<OrdersPage />);
    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument();
  });

  it('shows an error state when the fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));
    renderWithProviders(<OrdersPage />);
    expect(await screen.findByText(/failed to load/i)).toBeInTheDocument();
  });
});
