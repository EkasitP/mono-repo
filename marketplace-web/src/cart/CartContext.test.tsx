import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { CartProvider, useCart, CART_KEY } from './CartContext';
import type { Product } from '../lib/types';

const prod = (id: string, price: number | null = 10, stock: number | null = 5): Product => ({
  id,
  name: 'P' + id,
  description: null,
  storeId: 's1',
  createdAt: 'x',
  price,
  stock,
  ratingAvg: null,
  ratingCount: 0,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
});

function wrapper({ children }: { children: ReactNode }) {
  return <CartProvider>{children}</CartProvider>;
}

describe('CartContext', () => {
  beforeEach(() => localStorage.clear());

  it('starts empty', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.items).toEqual([]);
    expect(result.current.count).toBe(0);
    expect(result.current.subtotal).toBe(0);
  });

  it('adds and increments quantity, tracks count + subtotal', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10)));
    act(() => result.current.add(prod('1', 10)));
    act(() => result.current.add(prod('2', 5)));
    expect(result.current.count).toBe(3);
    expect(result.current.subtotal).toBe(25);
    expect(result.current.items).toHaveLength(2);
  });

  it('treats null price as 0 in subtotal', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', null)));
    expect(result.current.subtotal).toBe(0);
    expect(result.current.count).toBe(1);
  });

  it('setQty clamps to >=1 and remove deletes the line', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10)));
    act(() => result.current.setQty('1', 4));
    expect(result.current.count).toBe(4);
    act(() => result.current.setQty('1', 0));
    expect(result.current.count).toBe(1); // clamped
    act(() => result.current.remove('1'));
    expect(result.current.items).toEqual([]);
  });

  it('clear empties the cart', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1')));
    act(() => result.current.clear());
    expect(result.current.items).toEqual([]);
  });

  it('persists to localStorage and rehydrates', () => {
    const { result, unmount } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10)));
    expect(localStorage.getItem(CART_KEY)).toContain('"id":"1"');
    unmount();
    const { result: again } = renderHook(() => useCart(), { wrapper });
    expect(again.current.count).toBe(1);
  });

  it('add beyond stock caps quantity at stock', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10, 3), 5)); // add 5 to stock-3 product → should cap at 3
    expect(result.current.count).toBe(3);
  });

  it('add again when already at stock stays at stock', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10, 3), 3)); // fill to stock
    act(() => result.current.add(prod('1', 10, 3), 1)); // try to add more
    expect(result.current.count).toBe(3);
  });

  it('setQty above stock caps at stock', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10, 3)));
    act(() => result.current.setQty('1', 99));
    expect(result.current.count).toBe(3);
  });

  it('setQty with null stock allows large quantity', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(prod('1', 10, null)));
    act(() => result.current.setQty('1', 999));
    expect(result.current.count).toBe(999);
  });
});
