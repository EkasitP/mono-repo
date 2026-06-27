import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/utils';
import { ChatWidget } from './ChatWidget';
import { useCart } from '../../cart/CartContext';
import { MockWebSocket, installMockWebSocket } from '../../test/mockWebSocket';

const card = {
  id: 'p1',
  name: 'Coffee Beans',
  description: 'Dark roast',
  storeId: 's1',
  price: 19.99,
  stock: 5,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function CartCount() {
  const { count } = useCart();
  return <div data-testid="count">{count}</div>;
}

beforeEach(() => installMockWebSocket());
afterEach(() => vi.unstubAllGlobals());

async function openConnectedWidget() {
  renderWithProviders(
    <>
      <ChatWidget />
      <CartCount />
    </>,
  );
  await userEvent.click(screen.getByRole('button', { name: /เปิดผู้ช่วย/ }));
  await waitFor(() => expect(MockWebSocket.instances.length).toBeGreaterThan(0));
  const ws = MockWebSocket.last();
  await act(async () => {
    ws.open();
    ws.emit({ type: 'ready' });
  });
  return ws;
}

describe('ChatWidget', () => {
  it('opens, renders an assistant product, and adds it to the cart', async () => {
    const ws = await openConnectedWidget();
    act(() => ws.emit({ type: 'products', items: [card] }));

    expect(await screen.findByText('Coffee Beans')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /เพิ่ม.*ลงตะกร้า/ }));
    expect(screen.getByTestId('count')).toHaveTextContent('1');
  });

  it('renders a proposed cart item under the suggestion heading', async () => {
    const ws = await openConnectedWidget();
    act(() => {
      ws.emit({ type: 'products', items: [card] });
      ws.emit({ type: 'suggestions', items: [{ productId: 'p1', quantity: 2 }] });
    });
    expect(await screen.findByText(/แนะนำให้เพิ่มลงตะกร้า/)).toBeInTheDocument();
  });

  it('hides the mic when the browser cannot capture audio (jsdom)', async () => {
    await openConnectedWidget();
    expect(screen.queryByRole('button', { name: /พูด/ })).not.toBeInTheDocument();
  });
});
