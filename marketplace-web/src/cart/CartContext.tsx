import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Product } from '../lib/types';

export const CART_KEY = 'mw_cart';

export interface CartLine {
  product: Product;
  quantity: number;
}

interface CartState {
  items: CartLine[];
  count: number;
  subtotal: number;
  add: (product: Product, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartState | null>(null);

function readStored(): CartLine[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartLine[]) : [];
  } catch {
    return [];
  }
}

function clampQty(product: Product, qty: number): number {
  const floor1 = Math.max(1, Math.floor(qty || 1));
  return product.stock != null ? Math.min(floor1, product.stock) : floor1;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>(() => readStored());

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      // storage full / unavailable — ignore for demo
    }
  }, [items]);

  function add(product: Product, qty = 1) {
    setItems((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === product.id
            ? { ...l, quantity: clampQty(product, l.quantity + qty) }
            : l,
        );
      }
      return [...prev, { product, quantity: clampQty(product, qty) }];
    });
  }

  function setQty(productId: string, qty: number) {
    setItems((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: clampQty(l.product, qty) } : l,
      ),
    );
  }

  function remove(productId: string) {
    setItems((prev) => prev.filter((l) => l.product.id !== productId));
  }

  function clear() {
    setItems([]);
  }

  const count = items.reduce((n, l) => n + l.quantity, 0);
  const subtotal = items.reduce((n, l) => n + (l.product.price ?? 0) * l.quantity, 0);

  return (
    <CartContext.Provider value={{ items, count, subtotal, add, setQty, remove, clear }}>
      {children}
    </CartContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
