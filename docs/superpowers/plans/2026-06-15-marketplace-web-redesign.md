# marketplace-web "Modern Commerce" Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the existing `marketplace-web` storefront to the approved "Modern Commerce" visual identity (Tailwind v4 design tokens) and add a real multi-item cart + checkout, client-side search + store filter, a hero, and emoji-gradient product thumbnails — with no backend/gateway/route-contract changes.

**Architecture:** A token layer in `src/index.css` (`@theme`) is the single source of truth for color/radius/shadow/font; every component consumes generated utility classes (`bg-surface`, `text-muted`, `rounded-card`, `shadow-lift`, `bg-accent`, …). A new `CartContext` (localStorage-backed) holds cart state; `/cart` checks out via the existing `usePlaceOrder` mutation (`POST /orders` with a multi-item array). Search/filter operate in-memory over the existing `useProducts()` data. All existing hooks (`src/hooks/queries.ts`), the API client (`src/lib/api.ts`), types, and routes are unchanged except adding `/cart` and a `CartProvider`.

**Tech Stack:** React 19, Vite 6, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`, `@theme`), react-router 7, TanStack Query 5, Vitest + @testing-library/react.

---

## Context the engineer needs (read once)

- Working dir for ALL commands: `/Users/oue/Documents/Oue_Data/Works/coding-projects/ekasit-scripts/mono-repo/marketplace-web`. Branch: `feat/web-redesign-modern-commerce`. Never touch `main`.
- Test runner: `npx vitest run <file>` for one suite; `npm test` for all; `npm run build` = `tsc -b && vite build` (also typechecks — run it every task; `noUnusedLocals`/`noUnusedParameters` are ON, and `tsconfig.node.json` includes `vitest-shim.d.ts`).
- Tests stub `global.fetch` with `vi.stubGlobal` and use the `renderWithProviders` helper in `src/test/utils.tsx`. **This helper must be updated in Task 3** to wrap `CartProvider` so component tests that use the cart work.
- The gateway product shape (already typed in `src/lib/types.ts`): `Product { id, name, description|null, storeId, createdAt, price:number|null, stock:number|null, store:{id,name,slug} }`. `Order.total` / `OrderItem.unitPrice` are JSON strings. Do not change these types.
- Tailwind v4 token mapping: a key in `@theme` named `--color-accent` generates `bg-accent text-accent border-accent`; `--radius-card` generates `rounded-card`; `--shadow-lift` generates `shadow-lift`; `--font-sans` sets the `font-sans` family. Class names in this plan assume the tokens defined in Task 1 exactly.
- Existing tests asserting the old order flow ("Place order", direct order POST from detail) are intentionally migrated to the cart flow in Tasks 6–8. That is expected, not a regression.

## File Structure

```
marketplace-web/src/
  index.css                      # MODIFY — @theme tokens + base body styles
  main.tsx                       # MODIFY — add <CartProvider> to provider stack
  lib/
    productVisuals.ts            # NEW — deterministic emoji+gradient per product
    productVisuals.test.ts       # NEW
  cart/
    CartContext.tsx              # NEW — CartProvider + useCart (localStorage)
    CartContext.test.tsx         # NEW
  test/
    utils.tsx                    # MODIFY — wrap CartProvider in renderWithProviders
  components/
    Skeleton.tsx                 # NEW — shimmer placeholder card
    Layout.tsx                   # MODIFY — restyle header + cart indicator + clear cart on logout
    ProductCard.tsx              # MODIFY — restyle + Add to cart + thumbnail
    RecommendationStrip.tsx      # MODIFY — restyle dark band
  pages/
    StorefrontPage.tsx           # MODIFY — hero, search, filter chips, skeletons
    CartPage.tsx                 # NEW — line items, subtotal, checkout
    CartPage.test.tsx            # NEW
    ProductDetailPage.tsx        # MODIFY — restyle + add-to-cart
    OrdersPage.tsx               # MODIFY — restyle
    OwnerDashboardPage.tsx       # MODIFY — restyle
    AdminPage.tsx                # MODIFY — restyle
    LoginPage.tsx                # MODIFY — restyle (centered card)
    RegisterPage.tsx             # MODIFY — restyle (centered card)
  App.tsx                        # MODIFY — add /cart route
```

---

## Task 1: Design tokens + base styles

**Files:**
- Modify: `marketplace-web/src/index.css`

- [ ] **Step 1: Replace `src/index.css` with the token layer**

```css
@import "tailwindcss";

@theme {
  --color-bg: #f7f7f8;
  --color-surface: #ffffff;
  --color-ink: #18181b;
  --color-muted: #71717a;
  --color-faint: #a1a1aa;
  --color-line: #e4e4e7;
  --color-line-strong: #d4d4d8;
  --color-accent: #4f46e5;
  --color-accent-press: #4338ca;
  --color-accent-soft: #eef2ff;
  --color-ok: #16a34a;
  --color-warn: #ea580c;
  --color-danger: #dc2626;

  --radius-card: 16px;
  --radius-control: 10px;

  --shadow-card: 0 1px 2px rgb(24 24 27 / 0.06), 0 1px 1px rgb(24 24 27 / 0.04);
  --shadow-lift: 0 10px 30px -12px rgb(24 24 27 / 0.18), 0 2px 6px rgb(24 24 27 / 0.06);

  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
}

@layer base {
  html, body, #root { height: 100%; }
  body {
    background: var(--color-bg);
    color: var(--color-ink);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
  }
}

@keyframes mw-shimmer {
  0% { background-position: -468px 0; }
  100% { background-position: 468px 0; }
}
.mw-skeleton {
  background: #ececef;
  background-image: linear-gradient(90deg, #ececef 0px, #f4f4f6 40px, #ececef 80px);
  background-size: 600px 100%;
  animation: mw-shimmer 1.3s linear infinite;
}
```

- [ ] **Step 2: Verify build compiles and tokens generate**

Run: `cd marketplace-web && npm run build`
Expected: `tsc -b` clean, vite build succeeds. (Tailwind compiles the `@theme`; no class is consumed yet, so this just proves the CSS is valid.)

- [ ] **Step 3: Run the full suite (no behavior changed yet)**

Run: `npm test`
Expected: all existing tests still pass (47).

- [ ] **Step 4: Commit**

```bash
git add src/index.css
git commit -m "feat(marketplace-web): design tokens + base styles for redesign"
```

---

## Task 2: Product visuals helper (emoji + gradient)

**Files:**
- Create: `marketplace-web/src/lib/productVisuals.ts`
- Test: `marketplace-web/src/lib/productVisuals.test.ts`

- [ ] **Step 1: Write the failing test**

`src/lib/productVisuals.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { productVisual } from './productVisuals';

describe('productVisual', () => {
  it('is deterministic for the same id', () => {
    const a = productVisual({ id: 'p1', name: 'Whatever' });
    const b = productVisual({ id: 'p1', name: 'Whatever' });
    expect(a).toEqual(b);
  });

  it('returns an emoji and a CSS gradient string', () => {
    const v = productVisual({ id: 'xyz', name: 'Random Thing' });
    expect(typeof v.emoji).toBe('string');
    expect(v.emoji.length).toBeGreaterThan(0);
    expect(v.gradient).toMatch(/linear-gradient/);
  });

  it('uses a keyword emoji when the name matches', () => {
    expect(productVisual({ id: '1', name: 'Coffee Beans 1kg' }).emoji).toBe('☕');
    expect(productVisual({ id: '2', name: 'Cordless Drill' }).emoji).toBe('🔩');
  });

  it('falls back to a stable default emoji for unknown names', () => {
    const v = productVisual({ id: 'same-id', name: 'Quibblefluff' });
    const w = productVisual({ id: 'same-id', name: 'Quibblefluff' });
    expect(v.emoji).toBe(w.emoji);
  });

  it('varies gradient by id across products', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => productVisual({ id, name: id }).gradient);
    expect(new Set(ids).size).toBeGreaterThan(1);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/lib/productVisuals.test.ts`
Expected: FAIL — `./productVisuals` has no exports.

- [ ] **Step 3: Implement `src/lib/productVisuals.ts`**

```ts
export interface ProductVisual {
  emoji: string;
  gradient: string;
}

// Soft two-stop gradients (light → mid) keyed by index.
const GRADIENTS = [
  'linear-gradient(135deg, #fde68a, #fbbf24)',
  'linear-gradient(135deg, #bfdbfe, #60a5fa)',
  'linear-gradient(135deg, #ddd6fe, #a78bfa)',
  'linear-gradient(135deg, #fecaca, #f87171)',
  'linear-gradient(135deg, #bbf7d0, #4ade80)',
  'linear-gradient(135deg, #a5f3fc, #22d3ee)',
  'linear-gradient(135deg, #fbcfe8, #f472b6)',
  'linear-gradient(135deg, #fed7aa, #fb923c)',
];

const DEFAULT_EMOJI = ['📦', '🛍️', '🧰', '🎁', '🪧', '🧶', '🔖', '🧴'];

// Keyword → emoji. First match wins (checked in order).
const KEYWORDS: Array<[RegExp, string]> = [
  [/coffee|bean|espresso/i, '☕'],
  [/mug|cup/i, '🥤'],
  [/press|tea|kettle/i, '🫖'],
  [/drill/i, '🔩'],
  [/screw|wrench|tool/i, '🪛'],
  [/tape|measure|ruler/i, '📏'],
  [/book|paper|note/i, '📒'],
  [/shirt|cloth|apparel/i, '👕'],
  [/phone|charger|cable|electronic/i, '🔌'],
  [/plant|seed|garden/i, '🪴'],
];

// Stable non-negative hash of a string (djb2).
function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

export function productVisual(product: { id: string; name: string }): ProductVisual {
  const h = hash(product.id);
  const gradient = GRADIENTS[h % GRADIENTS.length];
  const keyword = KEYWORDS.find(([re]) => re.test(product.name));
  const emoji = keyword ? keyword[1] : DEFAULT_EMOJI[h % DEFAULT_EMOJI.length];
  return { emoji, gradient };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/productVisuals.test.ts`
Expected: 5 passed.

- [ ] **Step 5: Build + commit**

```bash
npm run build
git add src/lib/productVisuals.ts src/lib/productVisuals.test.ts
git commit -m "feat(marketplace-web): deterministic product visuals (emoji + gradient)"
```

---

## Task 3: Cart context + test, wire provider

**Files:**
- Create: `marketplace-web/src/cart/CartContext.tsx`
- Test: `marketplace-web/src/cart/CartContext.test.tsx`
- Modify: `marketplace-web/src/main.tsx`
- Modify: `marketplace-web/src/test/utils.tsx`

- [ ] **Step 1: Write the failing test**

`src/cart/CartContext.test.tsx`:
```tsx
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { CartProvider, useCart, CART_KEY } from './CartContext';
import type { Product } from '../lib/types';

const prod = (id: string, price: number | null = 10): Product => ({
  id,
  name: 'P' + id,
  description: null,
  storeId: 's1',
  createdAt: 'x',
  price,
  stock: 5,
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
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/cart/CartContext.test.tsx`
Expected: FAIL — `./CartContext` has no exports.

- [ ] **Step 3: Implement `src/cart/CartContext.tsx`**

```tsx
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
          l.product.id === product.id ? { ...l, quantity: l.quantity + qty } : l,
        );
      }
      return [...prev, { product, quantity: qty }];
    });
  }

  function setQty(productId: string, qty: number) {
    const safe = Math.max(1, Math.floor(qty || 1));
    setItems((prev) => prev.map((l) => (l.product.id === productId ? { ...l, quantity: safe } : l)));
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
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/cart/CartContext.test.tsx`
Expected: 6 passed.

- [ ] **Step 5: Wire `CartProvider` into `src/main.tsx`**

Replace `src/main.tsx` with (adds CartProvider inside AuthProvider, around BrowserRouter):
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { CartProvider } from './cart/CartContext.tsx';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CartProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
```

- [ ] **Step 6: Update `src/test/utils.tsx` to wrap CartProvider**

Replace `renderWithProviders`'s wrapper so cart-using components work in tests. Full file:
```tsx
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { CartProvider } from '../cart/CartContext';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

export function renderWithProviders(
  ui: ReactElement,
  { route = '/', client = makeQueryClient() }: { route?: string; client?: QueryClient } = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <AuthProvider>
          <CartProvider>
            <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
          </CartProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}
```

- [ ] **Step 7: Full suite + build**

Run: `npm test && npm run build`
Expected: all pass (cart 6 + existing 47), build clean.

- [ ] **Step 8: Commit**

```bash
git add src/cart src/main.tsx src/test/utils.tsx
git commit -m "feat(marketplace-web): cart context with localStorage, wired into providers"
```

---

## Task 4: Skeleton component + ProductCard restyle (Add to cart)

**Files:**
- Create: `marketplace-web/src/components/Skeleton.tsx`
- Modify: `marketplace-web/src/components/ProductCard.tsx`
- Modify: `marketplace-web/src/components/ProductCard.test.tsx`

- [ ] **Step 1: Create `src/components/Skeleton.tsx`**

```tsx
export function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="mw-skeleton aspect-[16/11]" />
      <div className="flex flex-col gap-2 p-4">
        <div className="mw-skeleton h-4 w-2/3 rounded" />
        <div className="mw-skeleton h-3 w-1/3 rounded" />
        <div className="mw-skeleton mt-2 h-8 w-full rounded-control" />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Write the failing test (replace `ProductCard.test.tsx`)**

```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { ProductCard } from './ProductCard';
import { useCart } from '../cart/CartContext';
import type { Product } from '../lib/types';

const base: Product = {
  id: 'p1',
  name: 'Coffee Beans 1kg',
  description: 'Dark roast',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 19.99,
  stock: 5,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function CartCount() {
  const { count } = useCart();
  return <div data-testid="count">{count}</div>;
}

describe('ProductCard', () => {
  it('shows name, store, price and stock', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByText('Coffee Beans 1kg')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
    expect(screen.getByText(/\$19\.99/)).toBeInTheDocument();
    expect(screen.getByText(/5 in stock/i)).toBeInTheDocument();
  });

  it('shows "Unavailable" when price is null', () => {
    renderWithProviders(<ProductCard product={{ ...base, price: null }} />);
    expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
  });

  it('shows "Out of stock" when stock is 0', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: 0 }} />);
    expect(screen.getByText(/out of stock/i)).toBeInTheDocument();
  });

  it('shows "Stock unknown" when stock is null', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: null }} />);
    expect(screen.getByText(/stock unknown/i)).toBeInTheDocument();
  });

  it('adds the product to the cart when "Add to cart" is clicked', async () => {
    renderWithProviders(
      <>
        <ProductCard product={base} />
        <CartCount />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(screen.getByTestId('count')).toHaveTextContent('1');
  });

  it('disables Add to cart when out of stock', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: 0 }} />);
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeDisabled();
  });

  it('links to the product detail page', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/products/p1');
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/components/ProductCard.test.tsx`
Expected: FAIL — no "Add to cart" button / cart wiring yet.

- [ ] **Step 4: Replace `src/components/ProductCard.tsx`**

```tsx
import { Link } from 'react-router-dom';
import type { Product } from '../lib/types';
import { productVisual } from '../lib/productVisuals';
import { useCart } from '../cart/CartContext';

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const { emoji, gradient } = productVisual(product);
  const unpriced = product.price === null;
  const soldOut = product.stock === 0;

  const priceLabel = unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`;
  const stockLabel =
    product.stock === null
      ? 'Stock unknown'
      : soldOut
        ? 'Out of stock'
        : `${product.stock} in stock`;
  const lowStock = product.stock !== null && product.stock > 0 && product.stock <= 15;

  return (
    <div className="group flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition duration-150 hover:-translate-y-[3px] hover:shadow-lift">
      <Link to={`/products/${product.id}`} className="block">
        <div
          className="relative grid aspect-[16/11] place-items-center text-5xl"
          style={{ background: gradient }}
        >
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-card">
            {product.store.name}
          </span>
          <span aria-hidden="true">{emoji}</span>
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <Link to={`/products/${product.id}`} className="text-[15.5px] font-semibold tracking-tight hover:text-accent">
          {product.name}
        </Link>
        {product.description && <p className="text-[13px] text-muted">{product.description}</p>}
        <div className="mt-auto flex items-center justify-between pt-2.5">
          <span className={`text-lg font-bold tracking-tight ${unpriced ? 'text-faint' : 'text-ink'}`}>
            {priceLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
            <span
              className={`h-[7px] w-[7px] rounded-full ${soldOut ? 'bg-danger' : lowStock ? 'bg-warn' : 'bg-ok'}`}
            />
            {stockLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => add(product)}
          disabled={soldOut || unpriced}
          className="mt-3 w-full rounded-control bg-accent-soft py-2.5 text-sm font-semibold text-accent transition hover:bg-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-accent-soft disabled:hover:text-accent"
        >
          Add to cart
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/components/ProductCard.test.tsx`
Expected: 7 passed.

- [ ] **Step 6: Build + commit**

```bash
npm run build
git add src/components/Skeleton.tsx src/components/ProductCard.tsx src/components/ProductCard.test.tsx
git commit -m "feat(marketplace-web): restyle ProductCard with thumbnail + add-to-cart, skeleton"
```

---

## Task 5: Storefront restyle — hero, search, filter, skeletons

**Files:**
- Modify: `marketplace-web/src/pages/StorefrontPage.tsx`
- Modify: `marketplace-web/src/pages/StorefrontPage.test.tsx`

- [ ] **Step 1: Write the failing tests (replace `StorefrontPage.test.tsx`)**

```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { StorefrontPage } from './StorefrontPage';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
afterEach(() => vi.unstubAllGlobals());

const products = [
  { id: 'p1', name: 'Coffee Beans', description: null, storeId: 's1', createdAt: 'x', price: 19.99, stock: 5, store: { id: 's1', name: 'Acme', slug: 'acme' } },
  { id: 'p2', name: 'Cordless Drill', description: null, storeId: 's2', createdAt: 'x', price: 89, stock: 14, store: { id: 's2', name: 'Bolt', slug: 'bolt' } },
];

function stubProducts(list: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) =>
      url === '/api/products' ? Promise.resolve(jsonResponse(list)) : Promise.resolve(jsonResponse([])),
    ),
  );
}

describe('StorefrontPage', () => {
  it('renders a grid of products from GET /products', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText('Coffee Beans')).toBeInTheDocument();
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('shows an empty message when there are no products', async () => {
    stubProducts([]);
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/no products/i)).toBeInTheDocument();
  });

  it('shows an error message when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom')));
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/failed to load products/i)).toBeInTheDocument();
  });

  it('filters by search text (name)', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'drill');
    await waitFor(() => expect(screen.queryByText('Coffee Beans')).not.toBeInTheDocument());
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('filters by store chip', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.click(screen.getByRole('button', { name: 'Bolt' }));
    await waitFor(() => expect(screen.queryByText('Coffee Beans')).not.toBeInTheDocument());
    expect(screen.getByText('Cordless Drill')).toBeInTheDocument();
  });

  it('shows a no-matches message when search excludes everything', async () => {
    stubProducts(products);
    renderWithProviders(<StorefrontPage />);
    await screen.findByText('Coffee Beans');
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'zzzzz');
    expect(await screen.findByText(/no matches/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/StorefrontPage.test.tsx`
Expected: FAIL — no search box / store chips yet.

- [ ] **Step 3: Replace `src/pages/StorefrontPage.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';
import { SkeletonCard } from '../components/Skeleton';
import { RecommendationStrip } from '../components/RecommendationStrip';
import { useAuth } from '../auth/AuthContext';

export function StorefrontPage() {
  const { isAuthenticated } = useAuth();
  const { data: products, isLoading, isError, error } = useProducts();
  const [query, setQuery] = useState('');
  const [store, setStore] = useState<string>('all');

  const stores = useMemo(() => {
    const map = new Map<string, string>();
    (products ?? []).forEach((p) => map.set(p.store.id, p.store.name));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products ?? []).filter((p) => {
      const matchesStore = store === 'all' || p.store.id === store;
      const matchesQuery =
        q === '' || p.name.toLowerCase().includes(q) || p.store.name.toLowerCase().includes(q);
      return matchesStore && matchesQuery;
    });
  }, [products, query, store]);

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
      active ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-muted hover:text-ink'
    }`;

  return (
    <div>
      {isAuthenticated && <RecommendationStrip />}

      <section className="pb-2 pt-2">
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-accent">Polyglot demo storefront</p>
        <h1 className="mt-2.5 max-w-[620px] text-4xl font-bold leading-[1.05] tracking-[-0.03em]">
          Everything you need, from independent stores.
        </h1>
        <p className="mt-3 max-w-[520px] text-muted">
          Browse live inventory and pricing across every store — one cart, one checkout.
        </p>
        <div className="mt-5 max-w-[520px]">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, stores…"
            className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-faint focus:border-accent"
          />
        </div>
      </section>

      <div className="mb-4 mt-6 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold tracking-tight">All products</h2>
        <span className="text-[13px] text-faint">
          {products ? `${filtered.length} item${filtered.length === 1 ? '' : 's'}` : ''}
        </span>
        {stores.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={chip(store === 'all')} onClick={() => setStore('all')}>
              All
            </button>
            {stores.map((s) => (
              <button key={s.id} type="button" className={chip(store === s.id)} onClick={() => setStore(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-5 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}
      {isError && <p className="text-danger">Failed to load products: {(error as Error).message}</p>}
      {products && products.length === 0 && <p className="text-muted">No products yet.</p>}
      {products && products.length > 0 && filtered.length === 0 && (
        <p className="text-muted">No matches for your search.</p>
      )}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 gap-5 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/pages/StorefrontPage.test.tsx`
Expected: 6 passed.

- [ ] **Step 5: Build + commit**

```bash
npm run build
git add src/pages/StorefrontPage.tsx src/pages/StorefrontPage.test.tsx
git commit -m "feat(marketplace-web): storefront hero, search, store filter, skeletons"
```

---

## Task 6: Cart page + checkout, header cart indicator, Layout restyle

**Files:**
- Create: `marketplace-web/src/pages/CartPage.tsx`
- Test: `marketplace-web/src/pages/CartPage.test.tsx`
- Modify: `marketplace-web/src/App.tsx` (add `/cart` route)
- Modify: `marketplace-web/src/components/Layout.tsx` (restyle + cart button + clear cart on logout)
- Modify: `marketplace-web/src/components/Layout.test.tsx` (cart indicator; existing tests retained)

- [ ] **Step 1: Write the failing CartPage tests**

`src/pages/CartPage.test.tsx`:
```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { CartPage } from './CartPage';
import { useCart } from '../cart/CartContext';
import type { Product } from '../lib/types';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const prod: Product = {
  id: 'p1', name: 'Coffee Beans', description: null, storeId: 's1', createdAt: 'x',
  price: 10, stock: 5, store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function loginCustomer() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem('mw_user', JSON.stringify({ id: 'u1', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }));
}

function Seed() {
  const { add } = useCart();
  return <button onClick={() => add(prod, 2)}>seed</button>;
}

function tree() {
  return (
    <Routes>
      <Route path="/cart" element={<><Seed /><CartPage /></>} />
      <Route path="/orders" element={<p>orders page</p>} />
    </Routes>
  );
}

describe('CartPage', () => {
  it('shows an empty state when the cart is empty', () => {
    renderWithProviders(tree(), { route: '/cart' });
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('lists line items and subtotal', async () => {
    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    expect(screen.getByText('Coffee Beans')).toBeInTheDocument();
    expect(screen.getByText(/\$20\.00/)).toBeInTheDocument(); // 2 x $10 subtotal
  });

  it('checks out: POSTs combined items, clears, navigates to /orders', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1', userId: 'u1', total: '20.00', createdAt: 'x', items: [] }, 201));
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    await userEvent.click(screen.getByRole('button', { name: /checkout/i }));

    await waitFor(() => expect(screen.getByText('orders page')).toBeInTheDocument());
    const orderCall = fetchMock.mock.calls.find((c) => c[0] === '/api/orders');
    expect(JSON.parse(orderCall![1].body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });

  it('prompts non-customers to log in to check out', async () => {
    renderWithProviders(tree(), { route: '/cart' });
    await userEvent.click(screen.getByText('seed'));
    expect(screen.getByText(/log in as a customer/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /checkout/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/CartPage.test.tsx`
Expected: FAIL — `./CartPage` has no exports.

- [ ] **Step 3: Implement `src/pages/CartPage.tsx`**

```tsx
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../cart/CartContext';
import { useAuth } from '../auth/AuthContext';
import { usePlaceOrder } from '../hooks/queries';
import { productVisual } from '../lib/productVisuals';
import { ApiError } from '../lib/api';

export function CartPage() {
  const { items, subtotal, setQty, remove, clear } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const placeOrder = usePlaceOrder();
  const [error, setError] = useState('');

  const canCheckout = user?.role === 'CUSTOMER';

  async function checkout() {
    setError('');
    try {
      await placeOrder.mutateAsync({
        items: items.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
      });
      clear();
      navigate('/orders');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'checkout failed');
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Your cart is empty</h1>
        <p className="mt-2 text-muted">Find something you like in the shop.</p>
        <Link to="/" className="mt-4 inline-block rounded-control bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-press">
          Browse products
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div>
        <h1 className="mb-4 text-2xl font-bold tracking-tight">Your cart</h1>
        <ul className="flex flex-col gap-3">
          {items.map((l) => {
            const { emoji, gradient } = productVisual(l.product);
            return (
              <li key={l.product.id} className="flex items-center gap-4 rounded-card border border-line bg-surface p-3 shadow-card">
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-control text-2xl" style={{ background: gradient }}>
                  <span aria-hidden="true">{emoji}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{l.product.name}</p>
                  <p className="text-[13px] text-muted">{l.product.store.name}</p>
                  <p className="text-[13px] text-muted">
                    {l.product.price === null ? 'Unavailable' : `$${l.product.price.toFixed(2)}`} each
                  </p>
                </div>
                <input
                  type="number"
                  min={1}
                  aria-label={`Quantity for ${l.product.name}`}
                  value={l.quantity}
                  onChange={(e) => setQty(l.product.id, Number(e.target.value))}
                  className="w-16 rounded-control border border-line-strong px-2 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => remove(l.product.id)}
                  className="rounded-control px-2 py-1.5 text-sm text-muted hover:text-danger"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <aside className="h-fit rounded-card border border-line bg-surface p-5 shadow-card">
        <h2 className="text-lg font-semibold">Summary</h2>
        <div className="mt-3 flex items-center justify-between border-b border-line pb-3 text-sm text-muted">
          <span>Subtotal</span>
          <span className="text-base font-bold text-ink">${subtotal.toFixed(2)}</span>
        </div>
        {canCheckout ? (
          <button
            type="button"
            onClick={checkout}
            disabled={placeOrder.isPending}
            className="mt-4 w-full rounded-control bg-accent py-2.5 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            {placeOrder.isPending ? 'Placing order…' : 'Checkout'}
          </button>
        ) : (
          <p className="mt-4 text-sm text-muted">
            {user ? 'Only customers can check out.' : (
              <>
                Please <Link to="/login" className="text-accent underline">log in as a customer</Link> to check out.
              </>
            )}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      </aside>
    </div>
  );
}
```

> NOTE: the non-customer prompt text contains "log in as a customer" as a single matchable phrase (the test uses `/log in as a customer/i`). Keep that wording.

- [ ] **Step 4: Add the `/cart` route in `src/App.tsx`**

Replace `src/App.tsx` with (adds CartPage import + public `/cart` route):
```tsx
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { StorefrontPage } from './pages/StorefrontPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage } from './pages/CartPage';
import { OrdersPage } from './pages/OrdersPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<StorefrontPage />} />
        <Route path="products/:id" element={<ProductDetailPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="orders" element={<OrdersPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={['STORE_OWNER']} />}>
          <Route path="dashboard" element={<OwnerDashboardPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route path="admin" element={<AdminPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
```

- [ ] **Step 5: Replace `src/components/Layout.tsx`** (restyle + cart indicator + clear cart on logout)

```tsx
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const { count, clear } = useCart();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    clear();
    queryClient.clear();
    navigate('/login');
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition ${isActive ? 'text-ink' : 'text-muted hover:text-ink'}`;

  const initials = user?.name
    ? user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
    : '';

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-surface/80 backdrop-blur-md backdrop-saturate-150">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-5xl items-center gap-7 px-6">
          <Link to="/" className="mr-auto flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="grid h-[30px] w-[30px] place-items-center rounded-[9px] bg-gradient-to-br from-accent to-[#7c73ff] text-base font-extrabold text-white">
              M
            </span>
            Marketplace
          </Link>
          <NavLink to="/" className={linkClass} end>
            Shop
          </NavLink>
          {isAuthenticated && (
            <NavLink to="/orders" className={linkClass}>
              Orders
            </NavLink>
          )}
          {user?.role === 'STORE_OWNER' && (
            <NavLink to="/dashboard" className={linkClass}>
              Dashboard
            </NavLink>
          )}
          {user?.role === 'ADMIN' && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
          <Link
            to="/cart"
            className="flex items-center gap-2 rounded-control bg-ink px-3.5 py-2 text-sm font-semibold text-white"
          >
            Cart
            {count > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-px text-[11px] font-bold">{count}</span>
            )}
          </Link>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#fca5a5] to-[#f87171] text-[13px] font-bold text-white"
            >
              {initials}
            </button>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Login
              </NavLink>
              <NavLink to="/register" className={linkClass}>
                Register
              </NavLink>
            </>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
```

> NOTE: logout is now the avatar button (initials). The existing Layout test asserted a `/logout/i` button name and `Logout (name)` text — those assertions are updated in Step 6 to target the avatar button via its `title="Log out"` (accessible name) and to check cart-clear behavior.

- [ ] **Step 6: Replace `src/components/Layout.test.tsx`**

```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { Layout } from './Layout';
import { useCart } from '../cart/CartContext';

function login(role: string, name = 'Demo User') {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem('mw_user', JSON.stringify({ id: 'u', email: 'u@x.dev', name, role, storeId: role === 'STORE_OWNER' ? 's1' : null }));
}

function Seed() {
  const { add } = useCart();
  return (
    <button onClick={() => add({ id: 'p1', name: 'P', description: null, storeId: 's1', createdAt: 'x', price: 5, stock: 9, store: { id: 's1', name: 'Acme', slug: 'acme' } })}>
      seed
    </button>
  );
}

function tree() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<><Seed /><p>home content</p></>} />
      </Route>
      <Route path="/login" element={<p>login page</p>} />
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
    login('ADMIN');
    renderWithProviders(tree(), { route: '/' });
    expect(screen.getByRole('link', { name: /admin/i })).toBeInTheDocument();
  });

  it('hides the dashboard link from customers', () => {
    login('CUSTOMER');
    renderWithProviders(tree(), { route: '/' });
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();
  });

  it('shows the cart count and updates when items are added', async () => {
    renderWithProviders(tree(), { route: '/' });
    await userEvent.click(screen.getByText('seed'));
    const cartLink = screen.getByRole('link', { name: /cart/i });
    expect(cartLink).toHaveTextContent('1');
  });

  it('logout clears the token and cart and redirects to /login', async () => {
    login('CUSTOMER');
    renderWithProviders(tree(), { route: '/' });
    await userEvent.click(screen.getByText('seed'));
    await userEvent.click(screen.getByRole('button', { name: /log out/i }));
    expect(await screen.findByText('login page')).toBeInTheDocument();
    expect(localStorage.getItem('mw_token')).toBeNull();
    expect(localStorage.getItem('mw_cart')).toMatch(/^\[\]$|^null$|^$/);
  });
});
```

> NOTE: the logout test asserts the cart localStorage is emptied (`[]`). `clear()` sets items to `[]`, and the persistence effect writes `[]` to `mw_cart`. The regex tolerates `[]`.

- [ ] **Step 7: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/CartPage.test.tsx src/components/Layout.test.tsx`
Expected: CartPage 4 + Layout 5 = 9 passed.

- [ ] **Step 8: Full suite + build**

Run: `npm test && npm run build`
Expected: all pass, build clean.

- [ ] **Step 9: Commit**

```bash
git add src/pages/CartPage.tsx src/pages/CartPage.test.tsx src/App.tsx src/components/Layout.tsx src/components/Layout.test.tsx
git commit -m "feat(marketplace-web): cart page + checkout, header cart indicator, restyle layout"
```

---

## Task 7: Product detail restyle → add to cart

**Files:**
- Modify: `marketplace-web/src/pages/ProductDetailPage.tsx`
- Modify: `marketplace-web/src/pages/ProductDetailPage.test.tsx`

- [ ] **Step 1: Write the failing tests (replace `ProductDetailPage.test.tsx`)**

```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProductDetailPage } from './ProductDetailPage';
import { useCart } from '../cart/CartContext';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const product = {
  id: 'p1', name: 'Widget', description: 'A fine widget', storeId: 's1', createdAt: 'x',
  price: 10, stock: 3, store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function CartCount() {
  const { count } = useCart();
  return <div data-testid="count">{count}</div>;
}

function tree() {
  return (
    <Routes>
      <Route path="/products/:id" element={<><ProductDetailPage /><CartCount /></>} />
    </Routes>
  );
}

describe('ProductDetailPage', () => {
  it('renders product detail from GET /products/:id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    expect(await screen.findByRole('heading', { name: 'Widget' })).toBeInTheDocument();
    expect(screen.getByText('A fine widget')).toBeInTheDocument();
  });

  it('adds the given quantity to the cart', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    const qty = screen.getByLabelText(/quantity/i);
    await userEvent.clear(qty);
    await userEvent.type(qty, '2');
    await userEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
  });

  it('disables add to cart when out of stock', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...product, stock: 0 })));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeDisabled();
  });

  it('surfaces a load error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ error: 'not found' }, 404)));
    renderWithProviders(tree(), { route: '/products/p1' });
    expect(await screen.findByText(/failed to load/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/ProductDetailPage.test.tsx`
Expected: FAIL — page still has the old place-order flow.

- [ ] **Step 3: Replace `src/pages/ProductDetailPage.tsx`**

```tsx
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useProduct } from '../hooks/queries';
import { useCart } from '../cart/CartContext';
import { productVisual } from '../lib/productVisuals';

export function ProductDetailPage() {
  const { id = '' } = useParams();
  const { data: product, isLoading, isError, error } = useProduct(id);
  const { add } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  if (isLoading) return <p className="text-muted">Loading…</p>;
  if (isError) return <p className="text-danger">Failed to load: {(error as Error).message}</p>;
  if (!product) return <p className="text-muted">Not found.</p>;

  const unpriced = product.price === null;
  const soldOut = product.stock === 0;
  const { emoji, gradient } = productVisual(product);

  function addToCart() {
    add(product!, Math.max(1, Math.floor(quantity || 1)));
    setAdded(true);
  }

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="grid aspect-square place-items-center rounded-card text-8xl shadow-card" style={{ background: gradient }}>
        <span aria-hidden="true">{emoji}</span>
      </div>
      <div>
        <Link to="/" className="text-sm text-accent hover:underline">← Back to shop</Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">{product.name}</h1>
        <p className="text-muted">{product.store.name}</p>
        {product.description && <p className="mt-3 text-ink/80">{product.description}</p>}
        <div className="mt-4 flex items-center gap-4">
          <span className="text-2xl font-bold tracking-tight">
            {unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`}
          </span>
          <span className={soldOut ? 'text-danger' : 'text-muted'}>
            {product.stock === null ? 'Stock unknown' : soldOut ? 'Out of stock' : `${product.stock} in stock`}
          </span>
        </div>

        {added && (
          <p className="mt-4 rounded-control bg-accent-soft px-3 py-2 text-sm text-accent">
            Added to cart. <Link to="/cart" className="font-semibold underline">View cart</Link>
          </p>
        )}

        <div className="mt-4 flex items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Quantity</span>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
              className="w-24 rounded-control border border-line-strong px-3 py-2"
            />
          </label>
          <button
            type="button"
            onClick={addToCart}
            disabled={soldOut || unpriced}
            className="rounded-control bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            Add to cart
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/pages/ProductDetailPage.test.tsx`
Expected: 4 passed.

- [ ] **Step 5: Build + commit**

```bash
npm run build
git add src/pages/ProductDetailPage.tsx src/pages/ProductDetailPage.test.tsx
git commit -m "feat(marketplace-web): restyle product detail with add-to-cart"
```

---

## Task 8: Restyle Orders, Owner dashboard, Admin (no logic change)

**Files:**
- Modify: `marketplace-web/src/pages/OrdersPage.tsx`
- Modify: `marketplace-web/src/pages/OwnerDashboardPage.tsx`
- Modify: `marketplace-web/src/pages/AdminPage.tsx`

These restyle to tokens only; behavior and existing tests are unchanged. After each replacement, run that page's existing test to confirm it still passes.

- [ ] **Step 1: Replace `src/pages/OrdersPage.tsx`**

```tsx
import { useOrders } from '../hooks/queries';

export function OrdersPage() {
  const { data: orders, isLoading, isError, error } = useOrders();

  if (isLoading) return <p className="text-muted">Loading orders…</p>;
  if (isError) return <p className="text-danger">Failed to load: {(error as Error).message}</p>;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Your orders</h1>
      {orders && orders.length === 0 && <p className="text-muted">No orders yet.</p>}
      <ul className="flex flex-col gap-4">
        {orders?.map((order) => (
          <li key={order.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm text-faint">#{order.id.slice(0, 8)}</span>
              <span className="text-sm text-muted">{new Date(order.createdAt).toLocaleDateString()}</span>
              <span className="font-bold">${Number(order.total).toFixed(2)}</span>
            </div>
            <ul className="mt-2 text-sm text-muted">
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.quantity} × {item.productId.slice(0, 8)} @ ${Number(item.unitPrice).toFixed(2)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Run Orders test**

Run: `cd marketplace-web && npx vitest run src/pages/OrdersPage.test.tsx`
Expected: 3 passed (unchanged).

- [ ] **Step 3: Replace `src/pages/OwnerDashboardPage.tsx`**

```tsx
import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useProducts, useStoreOrders, useCreateProduct } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function OwnerDashboardPage() {
  const { user } = useAuth();
  const storeId = user?.storeId ?? '';
  const { data: allProducts } = useProducts();
  const { data: storeOrders } = useStoreOrders(storeId);
  const createProduct = useCreateProduct();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const myProducts = useMemo(
    () => (allProducts ?? []).filter((p) => p.storeId === storeId),
    [allProducts, storeId],
  );

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await createProduct.mutateAsync({ name, description: description || undefined });
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'create failed');
    }
  }

  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Store dashboard</h1>

      <section className={card}>
        <h2 className="mb-2 text-lg font-semibold">
          Orders: {storeOrders ? `${storeOrders.length} order${storeOrders.length === 1 ? '' : 's'}` : '…'}
        </h2>
        <p className="text-sm text-muted">Orders containing items from your store.</p>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">Your products</h2>
        <p className="mb-3 text-xs text-faint">
          Price and stock are read-only here (managed by the pricing/inventory services).
        </p>
        <ul className="flex flex-col gap-2">
          {myProducts.map((p) => (
            <li key={p.id} className="flex items-center justify-between border-b border-line pb-2 text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted">
                {p.price === null ? 'Unavailable' : `$${p.price.toFixed(2)}`} · {p.stock === null ? '?' : p.stock} in stock
              </span>
            </li>
          ))}
          {myProducts.length === 0 && <li className="text-muted">No products yet.</li>}
        </ul>
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Add a product</h2>
        <form onSubmit={onAdd} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">New product name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
          </label>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            type="submit"
            disabled={createProduct.isPending}
            className="self-start rounded-control bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            {createProduct.isPending ? 'Adding…' : 'Add product'}
          </button>
        </form>
        <p className="mt-2 text-xs text-faint">New products start at stock 100, price $9.99.</p>
      </section>
    </div>
  );
}
```

- [ ] **Step 4: Run Owner test**

Run: `npx vitest run src/pages/OwnerDashboardPage.test.tsx`
Expected: 3 passed (unchanged).

- [ ] **Step 5: Replace `src/pages/AdminPage.tsx`**

```tsx
import { useState, type FormEvent } from 'react';
import { useStores, useCreateStore } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function AdminPage() {
  const { data: stores, isLoading, isError } = useStores();
  const createStore = useCreateStore();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [error, setError] = useState('');
  const [created, setCreated] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCreated('');
    try {
      await createStore.mutateAsync({
        name,
        slug,
        description: description || undefined,
        owner: { name: ownerName, email: ownerEmail, password: ownerPassword },
      });
      setCreated(`Store "${name}" created.`);
      setName('');
      setSlug('');
      setDescription('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'create failed');
    }
  }

  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Admin · Stores</h1>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Stores</h2>
        <ul className="flex flex-col gap-2">
          {isLoading && <li className="text-muted">Loading…</li>}
          {isError && <li className="text-danger">Failed to load stores.</li>}
          {stores?.map((s) => (
            <li key={s.id} className="flex items-center justify-between border-b border-line pb-2 text-sm">
              <span className="font-medium">{s.name}</span>
              <span className="text-muted">/{s.slug}</span>
            </li>
          ))}
          {stores && stores.length === 0 && <li className="text-muted">No stores yet.</li>}
        </ul>
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Create store + owner</h2>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Store name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Slug</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner name</span>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner email</span>
            <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Owner password</span>
            <input type="password" minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} required className={field} />
          </label>
          {error && <p className="text-sm text-danger sm:col-span-2">{error}</p>}
          {created && <p className="text-sm text-ok sm:col-span-2">{created}</p>}
          <button
            type="submit"
            disabled={createStore.isPending}
            className="self-start rounded-control bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50 sm:col-span-2"
          >
            {createStore.isPending ? 'Creating…' : 'Create store'}
          </button>
        </form>
      </section>
    </div>
  );
}
```

- [ ] **Step 6: Run Admin test**

Run: `npx vitest run src/pages/AdminPage.test.tsx`
Expected: 2 passed (unchanged).

- [ ] **Step 7: Full suite + build + commit**

```bash
npm test && npm run build
git add src/pages/OrdersPage.tsx src/pages/OwnerDashboardPage.tsx src/pages/AdminPage.tsx
git commit -m "feat(marketplace-web): restyle orders, owner dashboard, admin pages"
```

---

## Task 9: Restyle auth pages + recommendation strip

**Files:**
- Modify: `marketplace-web/src/pages/LoginPage.tsx`
- Modify: `marketplace-web/src/pages/RegisterPage.tsx`
- Modify: `marketplace-web/src/components/RecommendationStrip.tsx`

Restyle only; behavior + existing tests unchanged.

- [ ] **Step 1: Replace `src/pages/LoginPage.tsx`**

```tsx
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useLogin } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const mutation = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await mutation.mutateAsync({ email, password });
      login(res.token, res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'login failed');
    }
  }

  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="mx-auto mt-8 max-w-sm rounded-card border border-line bg-surface p-6 shadow-card">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Log in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className={field} />
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded-control bg-accent px-3 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
        >
          {mutation.isPending ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        No account?{' '}
        <Link to="/register" className="text-accent underline">Register</Link>
      </p>
    </div>
  );
}
```

- [ ] **Step 2: Replace `src/pages/RegisterPage.tsx`**

```tsx
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useRegister } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const mutation = useRegister();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await mutation.mutateAsync({ name, email, password });
      login(res.token, res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'registration failed');
    }
  }

  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="mx-auto mt-8 max-w-sm rounded-card border border-line bg-surface p-6 shadow-card">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Create account</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required className={field} />
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded-control bg-accent px-3 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
        >
          {mutation.isPending ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        Have an account?{' '}
        <Link to="/login" className="text-accent underline">Log in</Link>
      </p>
    </div>
  );
}
```

- [ ] **Step 3: Replace `src/components/RecommendationStrip.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { useRecommendations } from '../hooks/queries';

export function RecommendationStrip() {
  const { data: recs } = useRecommendations();

  if (!recs || recs.length === 0) return null;

  return (
    <section className="mb-6 flex flex-wrap items-center gap-5 rounded-card bg-gradient-to-br from-[#1e1b4b] to-[#312e81] px-6 py-5 text-white">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">You may also like</h2>
        <p className="mt-0.5 text-[12.5px] text-indigo-200">Picked from your recent orders</p>
      </div>
      <div className="ml-auto flex flex-wrap gap-2.5">
        {recs.map((r) => (
          <Link
            key={r.productId}
            to={`/products/${r.productId}`}
            className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-sm transition hover:bg-white/20"
          >
            <span className="font-semibold">{r.name}</span>
            <span className="ml-1.5 text-[12px] text-indigo-200">{r.store.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Run affected tests**

Run: `cd marketplace-web && npx vitest run src/pages/LoginPage.test.tsx src/pages/RegisterPage.test.tsx src/components/RecommendationStrip.test.tsx`
Expected: Login 2 + Register 2 + RecommendationStrip 2 = 6 passed (unchanged behavior).

- [ ] **Step 5: Full suite + build + commit**

```bash
npm test && npm run build
git add src/pages/LoginPage.tsx src/pages/RegisterPage.tsx src/components/RecommendationStrip.tsx
git commit -m "feat(marketplace-web): restyle auth pages + recommendation strip"
```

---

## Task 10: Final verification + container rebuild + screenshots

**Files:** none (verification only).

- [ ] **Step 1: Full suite + build gate**

Run: `cd marketplace-web && npm test && npm run build`
Expected: all suites green (existing 47 minus migrated assertions + new cart/visuals/search tests), `tsc -b` clean, `dist/` written. Record the final test count.

- [ ] **Step 2: Rebuild + restart the container (BACKGROUND ONLY — Docker freeze rule)**

Do NOT run `docker build` / `docker compose up --build` in the foreground. The controller runs it with `run_in_background: true` + a Monitor, or asks the user to run it. Command:
```bash
docker compose up -d --build marketplace-web
```
Then verify (foreground-safe; the container serves on internal 3000, host 3001):
- `docker compose ps marketplace-web` → running/healthy
- HTTP check via a Node fetch (the tool shell intercepts curl/wget): GET `http://localhost:3001/` → 200 HTML; GET `http://localhost:3001/api/products` → 200 JSON.

- [ ] **Step 3: Re-screenshot the live redesigned app**

Use the existing Playwright setup (`/tmp/pwplay`, chromium installed) to re-shoot the live pages at `http://localhost:3001`: storefront (anon + customer), product detail, cart with items, checkout/orders, owner dashboard, admin. Confirm the look matches the approved mockup (`/tmp/pwplay/shots/mock-modern-commerce.png`). Send the screenshots to the user.

- [ ] **Step 4: Finish the branch**

Use superpowers:finishing-a-development-branch to merge `feat/web-redesign-modern-commerce` → `main` locally (no remote), verifying tests on the merged result, then delete the branch.

---

## Self-Review (author check against spec)

**Spec coverage:**
- Design tokens / Modern Commerce language → Task 1. ✅
- Emoji-gradient thumbnails (deterministic) → Task 2 (`productVisuals`), used in Tasks 4/6/7. ✅
- Cart (context + persistence + clear-on-logout) → Task 3 (+ logout wiring in Task 6). ✅
- ProductCard restyle + add-to-cart → Task 4. ✅
- Storefront hero + search + store filter + skeletons → Task 5. ✅
- Cart page + checkout (reuse POST /orders multi-item) + header indicator + Layout restyle → Task 6. ✅
- Product detail restyle → add-to-cart (single-order flow removed) → Task 7. ✅
- Orders / Owner / Admin restyle → Task 8. ✅
- Auth pages + recommendation strip restyle → Task 9. ✅
- Loading skeletons, empty/error states → Tasks 4/5/8 (Admin loading/error), CartPage empty. ✅
- Container unchanged, re-verify on 3001, re-screenshot, merge → Task 10. ✅
- No backend/gateway/type changes → confirmed; only `App.tsx` route add + `main.tsx`/`utils.tsx` provider wiring. ✅

**Placeholder scan:** none — every step has concrete code/commands.

**Type/name consistency:** `useCart()` API (`add/setQty/remove/clear/items/count/subtotal`), `CART_KEY`, `productVisual(...)→{emoji,gradient}`, token utility names (`bg-surface text-muted border-line rounded-card shadow-card shadow-lift bg-accent bg-accent-soft text-accent bg-ok bg-warn bg-danger`) are used identically across Tasks 1–9. The `usePlaceOrder` input shape `{ items: [{ productId, quantity }] }` matches `src/hooks/queries.ts`. Logout test targets the avatar button via `title="Log out"` accessible name, matching the Layout implementation.

**Migrated tests (intentional, not regressions):** ProductCard, StorefrontPage, ProductDetailPage, Layout test files are rewritten for the cart/redesign; Orders/Owner/Admin/Login/Register/RecommendationStrip tests are unchanged and must still pass after restyle.
