# marketplace-web (React + Vite storefront) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `marketplace-web`, a React + Vite single-page storefront on host port 3000 that talks only to the marketplace-api gateway (:4000) and exercises the full polyglot backend end-to-end with role-aware UI (CUSTOMER / STORE_OWNER / ADMIN).

**Architecture:** SPA served by Vite in dev and by nginx in the container. The browser never calls the Go/Rust/Python services or even marketplace-api directly — all `/api/*` requests hit the web origin and are reverse-proxied to marketplace-api (Vite dev-server proxy in dev, nginx `proxy_pass` in the container). This keeps a single origin and needs **zero changes to marketplace-api** (no CORS). JWT is stored in `localStorage`; an `AuthContext` exposes the current user and login/logout. Server state goes through TanStack Query v5; styling is Tailwind CSS v4 via the Vite plugin. Routing is react-router v7.

**Tech Stack:** React 19, TypeScript, Vite 6, react-router-dom 7, @tanstack/react-query 5, Tailwind CSS v4 (`@tailwindcss/vite`), Vitest + @testing-library/react + jsdom, nginx (container runtime).

---

## Design decisions (settled with user 2026-06-14)

- **Styling:** Tailwind CSS v4 via `@tailwindcss/vite` (no `tailwind.config.js`; `@import "tailwindcss"` in CSS).
- **Data layer:** TanStack Query v5 for all server reads/writes.
- **API access:** Vite dev proxy (`/api` → `http://localhost:4000`) + nginx reverse-proxy in the prod image. **No gateway change.**
- **Auth storage:** JWT in `localStorage` under key `mw_token` (demo-scope; documented XSS tradeoff in README).
- **Routing:** react-router-dom v7 (`BrowserRouter` in app, `MemoryRouter` in tests).

## Gateway capability boundaries (do NOT exceed — would require reopening merged services)

The storefront uses **only** these existing marketplace-api endpoints (verified against `marketplace-api/src/*/routes.ts`):

| Method | Path | Auth | Returns (relevant shape) |
|---|---|---|---|
| POST | `/auth/register` | — | `201 { token, user }` (always CUSTOMER) |
| POST | `/auth/login` | — | `200 { token, user }` |
| GET | `/stores` | — | `[{ id, name, slug, description }]` |
| POST | `/stores` | ADMIN | `201 { store, owner:{id,email} }` |
| PATCH | `/stores/:id` | ADMIN / own STORE_OWNER | `{ id, name, slug, description, createdAt }` |
| GET | `/stores/:id/orders` | ADMIN / own STORE_OWNER | `[{ id, userId, createdAt, items:[...] }]` (no `total`) |
| GET | `/products` | — | `[{ id, name, description, storeId, createdAt, price, stock, store:{id,name,slug} }]` |
| GET | `/products/:id` | — | one enriched product (same shape) |
| POST | `/products` | ADMIN / STORE_OWNER | `201 { id, name, description, storeId, createdAt }` (seeds stock=100, price=9.99) |
| PATCH | `/products/:id` | ADMIN / own STORE_OWNER | updated product (name/description only) |
| POST | `/orders` | CUSTOMER | `201 { id, userId, total, createdAt, items:[...] }` |
| GET | `/orders` | any auth | own orders (same shape) |
| GET | `/recommendations` | any auth | `[{ productId, name, store:{id,name,slug}, score }]` |

**Two deliberate scope gaps (document in README, do NOT build):**
1. **Live stock/price editing** — the gateway has no endpoint to set stock/price after creation (`POST /products` seeds them; `PATCH /products/:id` only touches name/description). The owner dashboard shows current stock/price **read-only** and can create products / edit name+description.
2. **Admin users list** — no `GET /users` endpoint exists. The admin panel manages **stores only** (list + create + edit).

## JSON type notes (verified against Prisma schema + enrich.ts)

- `Order.total` and `OrderItem.unitPrice` are Prisma `Decimal` → serialized as **strings** (e.g. `"19.98"`). Render with `Number(...)`.
- Product `price` (from pricing-api) and `stock` (from inventory-api) are **numbers or `null`** (`null` = specialist down → show "Unavailable").
- `createdAt` fields are ISO strings.

## Seed logins (from `marketplace-api/src/seed.ts`, after `make seed`)

- ADMIN: `admin@marketplace.dev` / `admin12345`
- STORE_OWNER: `owner@acme.dev` / `owner12345`, `owner@bolt.dev` / `owner12345`
- CUSTOMER: `customer@marketplace.dev` / `customer12345`

## File Structure

```
marketplace-web/
  package.json                 # deps + scripts (dev/build/preview/test)
  vite.config.ts               # react + tailwind plugins, dev proxy, vitest config
  tsconfig.json                # app TS config
  tsconfig.node.json           # config-file TS config
  index.html                   # SPA entry
  .gitignore
  .dockerignore
  Dockerfile                   # node build stage -> nginx runtime
  nginx.conf                   # static serve + /api reverse-proxy + SPA fallback
  README.md                    # role, port, run/test, scope limits
  src/
    main.tsx                   # providers: QueryClient, Auth, BrowserRouter
    App.tsx                    # route table
    index.css                  # @import "tailwindcss"
    vite-env.d.ts
    test/setup.ts              # jsdom + jest-dom + localStorage reset
    test/utils.tsx             # renderWithProviders helper
    lib/
      types.ts                 # shared API types
      api.ts                   # typed fetch wrapper (token inject, ApiError)
    auth/
      AuthContext.tsx          # provider + useAuth (token in localStorage)
    hooks/
      queries.ts               # TanStack Query hooks + mutations
    components/
      Layout.tsx               # nav (role-aware) + <Outlet/> + logout
      ProtectedRoute.tsx       # auth + role guard wrapper
      ProductCard.tsx          # one product tile
      RecommendationStrip.tsx  # "You may also like" row
    pages/
      LoginPage.tsx
      RegisterPage.tsx
      StorefrontPage.tsx       # product grid + recommendation strip
      ProductDetailPage.tsx    # detail + place-order
      OrdersPage.tsx           # order history
      OwnerDashboardPage.tsx   # own products (create/edit name) + store orders
      AdminPage.tsx            # stores list + create store
```

Tests are colocated as `*.test.ts(x)` next to the unit under test.

---

## Task 1: Scaffold project, tooling, and smoke test

**Files:**
- Create: `marketplace-web/package.json`
- Create: `marketplace-web/vite.config.ts`
- Create: `marketplace-web/tsconfig.json`
- Create: `marketplace-web/tsconfig.node.json`
- Create: `marketplace-web/index.html`
- Create: `marketplace-web/.gitignore`
- Create: `marketplace-web/src/vite-env.d.ts`
- Create: `marketplace-web/src/index.css`
- Create: `marketplace-web/src/main.tsx`
- Create: `marketplace-web/src/App.tsx`
- Create: `marketplace-web/src/test/setup.ts`
- Create: `marketplace-web/src/test/utils.tsx`
- Test: `marketplace-web/src/App.test.tsx`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "marketplace-web",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port 3000",
    "build": "tsc -b && vite build",
    "preview": "vite preview --port 3000",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.62.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-router-dom": "^7.1.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@testing-library/jest-dom": "^6.6.0",
    "@testing-library/react": "^16.1.0",
    "@testing-library/user-event": "^14.5.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.0",
    "vite": "^6.0.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create config files**

`vite.config.ts`:
```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "types": ["vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

`tsconfig.node.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

- [ ] **Step 3: Create entry HTML + CSS + env types**

`index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Marketplace</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`src/index.css`:
```css
@import "tailwindcss";
```

`src/vite-env.d.ts`:
```ts
/// <reference types="vite/client" />
```

`.gitignore`:
```
node_modules
dist
*.local
.DS_Store
```

- [ ] **Step 4: Create app shell (`App.tsx`, `main.tsx`)**

`src/App.tsx` (placeholder routes; expanded in Task 5):
```tsx
export default function App() {
  return <h1>Marketplace</h1>;
}
```

`src/main.tsx`:
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
```

> NOTE: `main.tsx` imports `./auth/AuthContext.tsx`, created in Task 3. The app will not run end-to-end until Task 3, but `npm test` (Task 1) and `npm run build` checks happen against the smoke test which does not import `main.tsx`. If `tsc -b` in Step 8 fails on the missing import, create a minimal stub `src/auth/AuthContext.tsx` now: `export function AuthProvider({ children }: { children: React.ReactNode }) { return <>{children}</>; }` — Task 3 replaces it fully.

- [ ] **Step 5: Create test setup + helper**

`src/test/setup.ts`:
```ts
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
```

`src/test/utils.tsx` (shared render helper used by later tasks):
```tsx
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';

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
          <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}
```

> NOTE: `utils.tsx` also imports `../auth/AuthContext`. The same stub guidance from Step 4 applies until Task 3.

- [ ] **Step 6: Write the failing smoke test**

`src/App.test.tsx`:
```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from './test/utils';
import App from './App';

describe('App', () => {
  it('renders the marketplace heading', () => {
    renderWithProviders(<App />);
    expect(screen.getByRole('heading', { name: /marketplace/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 7: Install deps and run the test**

Run:
```bash
cd marketplace-web && npm install
```
Then create the Task-3 stub if needed (see Step 4 NOTE), and:
```bash
npm test
```
Expected: 1 passed (`App > renders the marketplace heading`).

- [ ] **Step 8: Verify production build compiles**

Run:
```bash
cd marketplace-web && npm run build
```
Expected: `tsc -b` passes and Vite writes `dist/`. (No proxy/runtime needed for build.)

- [ ] **Step 9: Commit**

```bash
git add marketplace-web
git commit -m "feat(marketplace-web): scaffold Vite+React+TS storefront with tooling"
```

---

## Task 2: Shared types + typed API client

**Files:**
- Create: `marketplace-web/src/lib/types.ts`
- Create: `marketplace-web/src/lib/api.ts`
- Test: `marketplace-web/src/lib/api.test.ts`

- [ ] **Step 1: Create `types.ts`**

```ts
export type Role = 'ADMIN' | 'STORE_OWNER' | 'CUSTOMER';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  storeId: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface StoreRef {
  id: string;
  name: string;
  slug: string;
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  createdAt: string;
  price: number | null;
  stock: number | null;
  store: StoreRef;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  storeId: string;
  quantity: number;
  unitPrice: string; // Prisma Decimal -> JSON string
}

export interface Order {
  id: string;
  userId: string;
  total: string; // Prisma Decimal -> JSON string
  createdAt: string;
  items: OrderItem[];
}

export interface Recommendation {
  productId: string;
  name: string;
  store: StoreRef;
  score: number;
}
```

- [ ] **Step 2: Write the failing test**

`src/lib/api.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { apiRequest, ApiError, TOKEN_KEY } from './api';

describe('apiRequest', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('GETs a JSON body from the /api-prefixed path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: '1' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const data = await apiRequest<Array<{ id: string }>>('/products');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/products');
    expect(init.method).toBe('GET');
    expect(data).toEqual([{ id: '1' }]);
  });

  it('attaches the bearer token when present', async () => {
    localStorage.setItem(TOKEN_KEY, 'abc.def');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/orders');

    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get('Authorization')).toBe('Bearer abc.def');
  });

  it('sends a JSON body for POST', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"id":"o1"}', { status: 201, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/orders', { method: 'POST', body: { items: [] } });

    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ items: [] });
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('throws ApiError with status and server message on non-2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"error":"invalid credentials"}', {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'invalid credentials',
    });
  });

  it('returns undefined for 204 No Content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const out = await apiRequest('/whatever', { method: 'DELETE' });
    expect(out).toBeUndefined();
  });
});
```

- [ ] **Step 2b: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/lib/api.test.ts`
Expected: FAIL — `./api` has no exports yet.

- [ ] **Step 3: Implement `api.ts`**

```ts
export const TOKEN_KEY = 'mw_token';
const BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

export async function apiRequest<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const init: RequestInit = { method: opts.method ?? 'GET', headers };
  if (opts.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    init.body = JSON.stringify(opts.body);
  }

  const res = await fetch(`${BASE}${path}`, init);

  if (res.status === 204 || res.headers.get('Content-Length') === '0') {
    if (!res.ok) throw new ApiError(res.status, res.statusText || 'request failed');
    return undefined as T;
  }

  const isJson = res.headers.get('Content-Type')?.includes('application/json');
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      isJson && payload && typeof payload === 'object' && 'error' in payload
        ? typeof payload.error === 'string'
          ? payload.error
          : JSON.stringify(payload.error)
        : res.statusText || 'request failed';
    throw new ApiError(res.status, message);
  }
  return payload as T;
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/lib/api.test.ts`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/lib
git commit -m "feat(marketplace-web): typed api client and shared types"
```

---

## Task 3: Auth context (token + current user)

**Files:**
- Create/replace: `marketplace-web/src/auth/AuthContext.tsx` (replaces any Task-1 stub)
- Test: `marketplace-web/src/auth/AuthContext.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/auth/AuthContext.test.tsx`:
```tsx
import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { TOKEN_KEY } from '../lib/api';
import type { User } from '../lib/types';

const user: User = {
  id: 'u1',
  email: 'c@x.dev',
  name: 'Cust',
  role: 'CUSTOMER',
  storeId: null,
};

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe('AuthContext', () => {
  beforeEach(() => localStorage.clear());

  it('starts logged out', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('login stores token + user and flips isAuthenticated', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.login('tok.123', user));
    expect(result.current.user).toEqual(user);
    expect(result.current.isAuthenticated).toBe(true);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok.123');
  });

  it('logout clears token + user', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.login('tok.123', user));
    act(() => result.current.logout());
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('rehydrates the user from localStorage on mount', () => {
    localStorage.setItem(TOKEN_KEY, 'tok.123');
    localStorage.setItem('mw_user', JSON.stringify(user));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(user);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/auth/AuthContext.test.tsx`
Expected: FAIL — `useAuth` not exported (or stub has no login).

- [ ] **Step 3: Implement `AuthContext.tsx`**

```tsx
import { createContext, useContext, useState, type ReactNode } from 'react';
import { TOKEN_KEY } from '../lib/api';
import type { User } from '../lib/types';

const USER_KEY = 'mw_user';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

function readStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw || !localStorage.getItem(TOKEN_KEY)) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => readStoredUser());

  function login(token: string, nextUser: User) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: user !== null, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/auth/AuthContext.test.tsx`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/auth
git commit -m "feat(marketplace-web): auth context with localStorage token persistence"
```

---

## Task 4: TanStack Query hooks + mutations

**Files:**
- Create: `marketplace-web/src/hooks/queries.ts`
- Test: `marketplace-web/src/hooks/queries.test.tsx`

These hooks wrap `apiRequest` and are the single place components fetch from. Mutations invalidate the right query keys.

- [ ] **Step 1: Write the failing test**

`src/hooks/queries.test.tsx`:
```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from '../test/utils';
import { useProducts, useRecommendations, usePlaceOrder } from './queries';

function wrap() {
  const client = makeQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { Wrapper, client };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('query hooks', () => {
  it('useProducts fetches GET /api/products', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse([{ id: 'p1', name: 'Widget' }]));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => useProducts(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 'p1', name: 'Widget' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/products');
  });

  it('useRecommendations fetches GET /api/recommendations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => useRecommendations(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/recommendations');
  });

  it('usePlaceOrder POSTs items to /api/orders', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    const { Wrapper } = wrap();
    const { result } = renderHook(() => usePlaceOrder(), { wrapper: Wrapper });

    await result.current.mutateAsync({ items: [{ productId: 'p1', quantity: 2 }] });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/orders');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/hooks/queries.test.tsx`
Expected: FAIL — `./queries` has no exports.

- [ ] **Step 3: Implement `queries.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../lib/api';
import type { AuthResponse, Order, Product, Recommendation, Store } from '../lib/types';

export const qk = {
  products: ['products'] as const,
  product: (id: string) => ['products', id] as const,
  orders: ['orders'] as const,
  recommendations: ['recommendations'] as const,
  stores: ['stores'] as const,
  storeOrders: (id: string) => ['stores', id, 'orders'] as const,
};

// --- queries ---

export function useProducts() {
  return useQuery({ queryKey: qk.products, queryFn: () => apiRequest<Product[]>('/products') });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: qk.product(id),
    queryFn: () => apiRequest<Product>(`/products/${id}`),
    enabled: Boolean(id),
  });
}

export function useOrders(enabled = true) {
  return useQuery({
    queryKey: qk.orders,
    queryFn: () => apiRequest<Order[]>('/orders'),
    enabled,
  });
}

export function useRecommendations(enabled = true) {
  return useQuery({
    queryKey: qk.recommendations,
    queryFn: () => apiRequest<Recommendation[]>('/recommendations'),
    enabled,
  });
}

export function useStores() {
  return useQuery({ queryKey: qk.stores, queryFn: () => apiRequest<Store[]>('/stores') });
}

export function useStoreOrders(storeId: string, enabled = true) {
  return useQuery({
    queryKey: qk.storeOrders(storeId),
    queryFn: () => apiRequest<Order[]>(`/stores/${storeId}/orders`),
    enabled: enabled && Boolean(storeId),
  });
}

// --- mutations ---

export interface Credentials {
  email: string;
  password: string;
}
export interface RegisterInput extends Credentials {
  name: string;
}

export function useLogin() {
  return useMutation({
    mutationFn: (input: Credentials) =>
      apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: input }),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: input }),
  });
}

export interface PlaceOrderInput {
  items: Array<{ productId: string; quantity: number }>;
}

export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PlaceOrderInput) =>
      apiRequest<Order>('/orders', { method: 'POST', body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: qk.products });
      qc.invalidateQueries({ queryKey: qk.recommendations });
    },
  });
}

export interface CreateProductInput {
  name: string;
  description?: string;
  storeId?: string;
}

export function useCreateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProductInput) =>
      apiRequest<Product>('/products', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.products }),
  });
}

export interface UpdateProductInput {
  id: string;
  name?: string;
  description?: string;
}

export function useUpdateProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateProductInput) =>
      apiRequest<Product>(`/products/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.products }),
  });
}

export interface CreateStoreInput {
  name: string;
  slug: string;
  description?: string;
  owner: { email: string; password: string; name: string };
}

export function useCreateStore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateStoreInput) =>
      apiRequest('/stores', { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.stores }),
  });
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/hooks/queries.test.tsx`
Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/hooks
git commit -m "feat(marketplace-web): TanStack Query hooks for gateway endpoints"
```

---

## Task 5: Layout, protected routes, and route table

**Files:**
- Create: `marketplace-web/src/components/Layout.tsx`
- Create: `marketplace-web/src/components/ProtectedRoute.tsx`
- Modify: `marketplace-web/src/App.tsx` (replace placeholder with route table)
- Test: `marketplace-web/src/components/ProtectedRoute.test.tsx`
- Test: `marketplace-web/src/components/Layout.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/components/ProtectedRoute.test.tsx`:
```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProtectedRoute } from './ProtectedRoute';
import { useAuth } from '../auth/AuthContext';

function Seed({ token }: { token: string }) {
  const { login } = useAuth();
  login(token, {
    id: 'u1',
    email: 'o@acme.dev',
    name: 'Owner',
    role: 'STORE_OWNER',
    storeId: 's1',
  });
  return null;
}

function tree() {
  return (
    <Routes>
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
  });
});
```

`src/components/Layout.test.tsx`:
```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { Layout } from './Layout';

function tree() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<p>home content</p>} />
      </Route>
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
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'a', email: 'a@x.dev', name: 'Admin', role: 'ADMIN', storeId: null }),
    );
    renderWithProviders(tree(), { route: '/' });
    expect(screen.getByRole('link', { name: /admin/i })).toBeInTheDocument();
  });

  it('hides the owner dashboard link from customers', () => {
    localStorage.setItem('mw_token', 't');
    localStorage.setItem(
      'mw_user',
      JSON.stringify({ id: 'c', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }),
    );
    renderWithProviders(tree(), { route: '/' });
    expect(screen.queryByRole('link', { name: /dashboard/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd marketplace-web && npx vitest run src/components/ProtectedRoute.test.tsx src/components/Layout.test.tsx`
Expected: FAIL — components do not exist.

- [ ] **Step 3: Implement `ProtectedRoute.tsx`**

```tsx
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { Role } from '../lib/types';

export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (roles && (!user || !roles.includes(user.role))) return <Navigate to="/" replace />;
  return <Outlet />;
}
```

- [ ] **Step 4: Implement `Layout.tsx`**

```tsx
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-2 rounded hover:bg-gray-100 ${isActive ? 'font-semibold text-blue-700' : 'text-gray-700'}`;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3">
          <Link to="/" className="mr-auto text-lg font-bold">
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
          {isAuthenticated ? (
            <button
              onClick={handleLogout}
              className="rounded bg-gray-800 px-3 py-2 text-white hover:bg-gray-700"
            >
              Logout ({user?.name})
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
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
```

- [ ] **Step 5: Replace `App.tsx` with the route table**

```tsx
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { StorefrontPage } from './pages/StorefrontPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { OrdersPage } from './pages/OrdersPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<StorefrontPage />} />
        <Route path="products/:id" element={<ProductDetailPage />} />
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

> NOTE: `App.tsx` now imports pages created in Tasks 6–12. To keep the suite green between tasks, create minimal stub files for each page now (each exporting a named component returning `null`), e.g. `src/pages/LoginPage.tsx`: `export function LoginPage() { return null; }`. Later tasks replace each stub with the real page. The smoke test from Task 1 (`App.test.tsx`) asserted a `marketplace` heading that no longer exists once `App` renders routes — **update `App.test.tsx`** in this task to assert the Storefront route renders instead:
> ```tsx
> // src/App.test.tsx (replace body)
> import { describe, it, expect } from 'vitest';
> import { screen } from '@testing-library/react';
> import { renderWithProviders } from './test/utils';
> import App from './App';
> describe('App routing', () => {
>   it('renders the storefront at /', () => {
>     renderWithProviders(<App />, { route: '/' });
>     // Storefront stub renders nothing yet; assert the nav brand from Layout.
>     expect(screen.getByRole('link', { name: /^marketplace$/i })).toBeInTheDocument();
>   });
> });
> ```

- [ ] **Step 6: Create page stubs (so `App.tsx` compiles)**

Create each of these with a one-line named export returning `null`:
`src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/StorefrontPage.tsx`, `src/pages/ProductDetailPage.tsx`, `src/pages/OrdersPage.tsx`, `src/pages/OwnerDashboardPage.tsx`, `src/pages/AdminPage.tsx`.

Example:
```tsx
export function LoginPage() {
  return null;
}
```
(Repeat with the matching component name for each file.)

- [ ] **Step 7: Run the tests**

Run: `cd marketplace-web && npm test`
Expected: all pass (ProtectedRoute 3, Layout 3, App 1, plus prior suites).

- [ ] **Step 8: Commit**

```bash
git add marketplace-web/src
git commit -m "feat(marketplace-web): layout, role-aware nav, protected routes, route table"
```

---

## Task 6: Login and Register pages

**Files:**
- Replace: `marketplace-web/src/pages/LoginPage.tsx`
- Replace: `marketplace-web/src/pages/RegisterPage.tsx`
- Test: `marketplace-web/src/pages/LoginPage.test.tsx`
- Test: `marketplace-web/src/pages/RegisterPage.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/pages/LoginPage.test.tsx`:
```tsx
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
```

`src/pages/RegisterPage.test.tsx`:
```tsx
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
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd marketplace-web && npx vitest run src/pages/LoginPage.test.tsx src/pages/RegisterPage.test.tsx`
Expected: FAIL — stubs render `null`, no form fields.

- [ ] **Step 3: Implement `LoginPage.tsx`**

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

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-4 text-2xl font-bold">Log in</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="rounded border px-3 py-2"
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded bg-blue-600 px-3 py-2 text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {mutation.isPending ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        No account?{' '}
        <Link to="/register" className="text-blue-700 underline">
          Register
        </Link>
      </p>
    </div>
  );
}
```

- [ ] **Step 4: Implement `RegisterPage.tsx`**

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

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-4 text-2xl font-bold">Create account</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="rounded border px-3 py-2"
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded bg-blue-600 px-3 py-2 text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {mutation.isPending ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-sm">
        Have an account?{' '}
        <Link to="/login" className="text-blue-700 underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/LoginPage.test.tsx src/pages/RegisterPage.test.tsx`
Expected: 3 passed.

- [ ] **Step 6: Commit**

```bash
git add marketplace-web/src/pages/LoginPage.tsx marketplace-web/src/pages/RegisterPage.tsx marketplace-web/src/pages/LoginPage.test.tsx marketplace-web/src/pages/RegisterPage.test.tsx
git commit -m "feat(marketplace-web): login and register pages"
```

---

## Task 7: Product card + storefront grid

**Files:**
- Create: `marketplace-web/src/components/ProductCard.tsx`
- Replace: `marketplace-web/src/pages/StorefrontPage.tsx`
- Test: `marketplace-web/src/components/ProductCard.test.tsx`
- Test: `marketplace-web/src/pages/StorefrontPage.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/components/ProductCard.test.tsx`:
```tsx
import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { ProductCard } from './ProductCard';
import type { Product } from '../lib/types';

const base: Product = {
  id: 'p1',
  name: 'Widget',
  description: 'A widget',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 19.99,
  stock: 5,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

describe('ProductCard', () => {
  it('shows name, store, price and stock', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByText('Widget')).toBeInTheDocument();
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
});
```

`src/pages/StorefrontPage.test.tsx`:
```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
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
  {
    id: 'p1',
    name: 'Widget',
    description: null,
    storeId: 's1',
    createdAt: '2026-06-14T00:00:00.000Z',
    price: 19.99,
    stock: 5,
    store: { id: 's1', name: 'Acme', slug: 'acme' },
  },
];

describe('StorefrontPage', () => {
  it('renders a grid of products from GET /products', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) =>
        url === '/api/products'
          ? Promise.resolve(jsonResponse(products))
          : Promise.resolve(jsonResponse([])),
      ),
    );

    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText('Widget')).toBeInTheDocument();
  });

  it('shows an empty message when there are no products', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    renderWithProviders(<StorefrontPage />);
    expect(await screen.findByText(/no products/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd marketplace-web && npx vitest run src/components/ProductCard.test.tsx src/pages/StorefrontPage.test.tsx`
Expected: FAIL — `ProductCard` missing; Storefront stub renders `null`.

- [ ] **Step 3: Implement `ProductCard.tsx`**

```tsx
import { Link } from 'react-router-dom';
import type { Product } from '../lib/types';

export function ProductCard({ product }: { product: Product }) {
  const priceLabel = product.price === null ? 'Unavailable' : `$${product.price.toFixed(2)}`;
  const stockLabel =
    product.stock === null
      ? 'Stock unknown'
      : product.stock === 0
        ? 'Out of stock'
        : `${product.stock} in stock`;

  return (
    <Link
      to={`/products/${product.id}`}
      className="flex flex-col rounded-lg border bg-white p-4 shadow-sm transition hover:shadow-md"
    >
      <h3 className="text-lg font-semibold">{product.name}</h3>
      <p className="text-sm text-gray-500">{product.store.name}</p>
      {product.description && (
        <p className="mt-1 line-clamp-2 text-sm text-gray-600">{product.description}</p>
      )}
      <div className="mt-auto flex items-center justify-between pt-3">
        <span className={`font-bold ${product.price === null ? 'text-gray-400' : 'text-gray-900'}`}>
          {priceLabel}
        </span>
        <span className={`text-sm ${product.stock === 0 ? 'text-red-600' : 'text-gray-500'}`}>
          {stockLabel}
        </span>
      </div>
    </Link>
  );
}
```

- [ ] **Step 4: Implement `StorefrontPage.tsx`** (recommendation strip added in Task 10)

```tsx
import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';

export function StorefrontPage() {
  const { data: products, isLoading, isError, error } = useProducts();

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Shop</h1>
      {isLoading && <p className="text-gray-500">Loading products…</p>}
      {isError && (
        <p className="text-red-600">Failed to load products: {(error as Error).message}</p>
      )}
      {products && products.length === 0 && <p className="text-gray-500">No products yet.</p>}
      {products && products.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Run the tests**

Run: `cd marketplace-web && npx vitest run src/components/ProductCard.test.tsx src/pages/StorefrontPage.test.tsx`
Expected: 5 passed.

- [ ] **Step 6: Commit**

```bash
git add marketplace-web/src/components/ProductCard.tsx marketplace-web/src/components/ProductCard.test.tsx marketplace-web/src/pages/StorefrontPage.tsx marketplace-web/src/pages/StorefrontPage.test.tsx
git commit -m "feat(marketplace-web): product card and storefront grid"
```

---

## Task 8: Product detail + place order

**Files:**
- Replace: `marketplace-web/src/pages/ProductDetailPage.tsx`
- Test: `marketplace-web/src/pages/ProductDetailPage.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/pages/ProductDetailPage.test.tsx`:
```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../test/utils';
import { ProductDetailPage } from './ProductDetailPage';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

const product = {
  id: 'p1',
  name: 'Widget',
  description: 'A fine widget',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 10,
  stock: 3,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function loginCustomer() {
  localStorage.setItem('mw_token', 't');
  localStorage.setItem(
    'mw_user',
    JSON.stringify({ id: 'u1', email: 'c@x.dev', name: 'Cust', role: 'CUSTOMER', storeId: null }),
  );
}

function tree() {
  return (
    <Routes>
      <Route path="/products/:id" element={<ProductDetailPage />} />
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

  it('hides the order form for anonymous visitors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(product)));
    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    expect(screen.queryByRole('button', { name: /place order/i })).not.toBeInTheDocument();
    expect(screen.getByText(/log in to order/i)).toBeInTheDocument();
  });

  it('lets a CUSTOMER place an order and shows confirmation', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/products/p1' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse(product));
      }
      if (url === '/api/orders' && init?.method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            { id: 'o1', userId: 'u1', total: '20.00', createdAt: 'x', items: [] },
            201,
          ),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });

    const qty = screen.getByLabelText(/quantity/i);
    await userEvent.clear(qty);
    await userEvent.type(qty, '2');
    await userEvent.click(screen.getByRole('button', { name: /place order/i }));

    await waitFor(() => expect(screen.getByText(/order placed/i)).toBeInTheDocument());
    const orderCall = fetchMock.mock.calls.find((c) => c[0] === '/api/orders');
    expect(JSON.parse(orderCall![1].body)).toEqual({ items: [{ productId: 'p1', quantity: 2 }] });
  });

  it('surfaces a 409 insufficient-stock error from the gateway', async () => {
    loginCustomer();
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/products/p1' && (!init || init.method === 'GET')) {
        return Promise.resolve(jsonResponse(product));
      }
      if (url === '/api/orders' && init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ error: 'insufficient stock for p1' }, 409));
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(tree(), { route: '/products/p1' });
    await screen.findByRole('heading', { name: 'Widget' });
    await userEvent.click(screen.getByRole('button', { name: /place order/i }));

    expect(await screen.findByText(/insufficient stock/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/ProductDetailPage.test.tsx`
Expected: FAIL — stub renders `null`.

- [ ] **Step 3: Implement `ProductDetailPage.tsx`**

```tsx
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useProduct, usePlaceOrder } from '../hooks/queries';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';

export function ProductDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { data: product, isLoading, isError, error } = useProduct(id);
  const placeOrder = usePlaceOrder();
  const [quantity, setQuantity] = useState(1);
  const [orderError, setOrderError] = useState('');
  const [placed, setPlaced] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setOrderError('');
    setPlaced(false);
    try {
      await placeOrder.mutateAsync({ items: [{ productId: id, quantity }] });
      setPlaced(true);
    } catch (err) {
      setOrderError(err instanceof ApiError ? err.message : 'order failed');
    }
  }

  if (isLoading) return <p className="text-gray-500">Loading…</p>;
  if (isError) return <p className="text-red-600">Failed to load: {(error as Error).message}</p>;
  if (!product) return <p className="text-gray-500">Not found.</p>;

  const canOrder = user?.role === 'CUSTOMER';
  const soldOut = product.stock === 0;
  const unpriced = product.price === null;

  return (
    <div className="max-w-xl">
      <Link to="/" className="text-sm text-blue-700 underline">
        ← Back to shop
      </Link>
      <h1 className="mt-2 text-3xl font-bold">{product.name}</h1>
      <p className="text-gray-500">{product.store.name}</p>
      {product.description && <p className="mt-3 text-gray-700">{product.description}</p>}
      <div className="mt-4 flex items-center gap-4">
        <span className="text-2xl font-bold">
          {unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`}
        </span>
        <span className={soldOut ? 'text-red-600' : 'text-gray-500'}>
          {product.stock === null
            ? 'Stock unknown'
            : soldOut
              ? 'Out of stock'
              : `${product.stock} in stock`}
        </span>
      </div>

      {placed && (
        <p className="mt-4 rounded bg-green-100 px-3 py-2 text-green-800">Order placed!</p>
      )}

      {canOrder ? (
        <form onSubmit={onSubmit} className="mt-4 flex items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Quantity</span>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
              className="w-24 rounded border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={placeOrder.isPending || soldOut || unpriced}
            className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {placeOrder.isPending ? 'Placing…' : 'Place order'}
          </button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-gray-500">
          {user ? 'Only customers can place orders.' : (
            <>
              <Link to="/login" className="text-blue-700 underline">
                Log in
              </Link>{' '}
              to order.
            </>
          )}
        </p>
      )}

      {orderError && <p className="mt-3 text-sm text-red-600">{orderError}</p>}
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/ProductDetailPage.test.tsx`
Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/pages/ProductDetailPage.tsx marketplace-web/src/pages/ProductDetailPage.test.tsx
git commit -m "feat(marketplace-web): product detail page with place-order flow"
```

---

## Task 9: Order history page

**Files:**
- Replace: `marketplace-web/src/pages/OrdersPage.tsx`
- Test: `marketplace-web/src/pages/OrdersPage.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/pages/OrdersPage.test.tsx`:
```tsx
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
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/OrdersPage.test.tsx`
Expected: FAIL — stub renders `null`.

- [ ] **Step 3: Implement `OrdersPage.tsx`**

```tsx
import { useOrders } from '../hooks/queries';

export function OrdersPage() {
  const { data: orders, isLoading, isError, error } = useOrders();

  if (isLoading) return <p className="text-gray-500">Loading orders…</p>;
  if (isError) return <p className="text-red-600">Failed to load: {(error as Error).message}</p>;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Your orders</h1>
      {orders && orders.length === 0 && <p className="text-gray-500">No orders yet.</p>}
      <ul className="flex flex-col gap-4">
        {orders?.map((order) => (
          <li key={order.id} className="rounded-lg border bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm text-gray-500">
                #{order.id.slice(0, 8)}
              </span>
              <span className="text-sm text-gray-500">
                {new Date(order.createdAt).toLocaleDateString()}
              </span>
              <span className="font-bold">${Number(order.total).toFixed(2)}</span>
            </div>
            <ul className="mt-2 text-sm text-gray-700">
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.quantity} × {item.productId.slice(0, 8)} @ $
                  {Number(item.unitPrice).toFixed(2)}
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

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/OrdersPage.test.tsx`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/pages/OrdersPage.tsx marketplace-web/src/pages/OrdersPage.test.tsx
git commit -m "feat(marketplace-web): order history page"
```

---

## Task 10: Recommendation strip on the storefront

**Files:**
- Create: `marketplace-web/src/components/RecommendationStrip.tsx`
- Modify: `marketplace-web/src/pages/StorefrontPage.tsx` (mount the strip for authenticated users)
- Test: `marketplace-web/src/components/RecommendationStrip.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/components/RecommendationStrip.test.tsx`:
```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { RecommendationStrip } from './RecommendationStrip';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('RecommendationStrip', () => {
  it('renders recommendations from GET /recommendations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse([
          { productId: 'p2', name: 'Gizmo', store: { id: 's1', name: 'Acme', slug: 'acme' }, score: 3 },
        ]),
      ),
    );
    renderWithProviders(<RecommendationStrip />);
    expect(await screen.findByText('Gizmo')).toBeInTheDocument();
    expect(screen.getByText(/you may also like/i)).toBeInTheDocument();
  });

  it('renders nothing when there are no recommendations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    const { container } = renderWithProviders(<RecommendationStrip />);
    // Wait a microtask for the query to resolve, then assert empty.
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('section')).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/components/RecommendationStrip.test.tsx`
Expected: FAIL — component missing.

- [ ] **Step 3: Implement `RecommendationStrip.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { useRecommendations } from '../hooks/queries';

export function RecommendationStrip() {
  const { data: recs } = useRecommendations();

  if (!recs || recs.length === 0) return null;

  return (
    <section className="mb-6 rounded-lg border bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-lg font-semibold">You may also like</h2>
      <div className="flex flex-wrap gap-3">
        {recs.map((r) => (
          <Link
            key={r.productId}
            to={`/products/${r.productId}`}
            className="rounded border px-3 py-2 text-sm hover:bg-gray-50"
          >
            <span className="font-medium">{r.name}</span>
            <span className="ml-2 text-gray-500">{r.store.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Mount the strip in `StorefrontPage.tsx` for authenticated users**

Replace the `StorefrontPage` body so it conditionally renders the strip. Full file:
```tsx
import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';
import { RecommendationStrip } from '../components/RecommendationStrip';
import { useAuth } from '../auth/AuthContext';

export function StorefrontPage() {
  const { isAuthenticated } = useAuth();
  const { data: products, isLoading, isError, error } = useProducts();

  return (
    <div>
      {isAuthenticated && <RecommendationStrip />}
      <h1 className="mb-4 text-2xl font-bold">Shop</h1>
      {isLoading && <p className="text-gray-500">Loading products…</p>}
      {isError && (
        <p className="text-red-600">Failed to load products: {(error as Error).message}</p>
      )}
      {products && products.length === 0 && <p className="text-gray-500">No products yet.</p>}
      {products && products.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
```

> NOTE: the existing `StorefrontPage.test.tsx` (Task 7) renders unauthenticated, so the strip stays hidden and those tests are unaffected. Re-run them in Step 5 to confirm.

- [ ] **Step 5: Run the tests**

Run: `cd marketplace-web && npx vitest run src/components/RecommendationStrip.test.tsx src/pages/StorefrontPage.test.tsx`
Expected: RecommendationStrip 2 passed, StorefrontPage 2 still passing.

- [ ] **Step 6: Commit**

```bash
git add marketplace-web/src/components/RecommendationStrip.tsx marketplace-web/src/components/RecommendationStrip.test.tsx marketplace-web/src/pages/StorefrontPage.tsx
git commit -m "feat(marketplace-web): recommendation strip on storefront"
```

---

## Task 11: Store-owner dashboard

Scope (gateway-bounded): list own-store products (with read-only price/stock), create a product, edit a product's name/description, view own store's orders. No stock/price editing (no gateway endpoint).

**Files:**
- Replace: `marketplace-web/src/pages/OwnerDashboardPage.tsx`
- Test: `marketplace-web/src/pages/OwnerDashboardPage.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/pages/OwnerDashboardPage.test.tsx`:
```tsx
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/OwnerDashboardPage.test.tsx`
Expected: FAIL — stub renders `null`.

- [ ] **Step 3: Implement `OwnerDashboardPage.tsx`**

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

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Store dashboard</h1>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-lg font-semibold">
          Orders: {storeOrders ? `${storeOrders.length} order${storeOrders.length === 1 ? '' : 's'}` : '…'}
        </h2>
        <p className="text-sm text-gray-500">Orders containing items from your store.</p>
      </section>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Your products</h2>
        <p className="mb-3 text-xs text-gray-400">
          Price and stock are read-only here (managed by the pricing/inventory services).
        </p>
        <ul className="flex flex-col gap-2">
          {myProducts.map((p) => (
            <li key={p.id} className="flex items-center justify-between border-b pb-2 text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-gray-500">
                {p.price === null ? 'Unavailable' : `$${p.price.toFixed(2)}`} ·{' '}
                {p.stock === null ? '?' : p.stock} in stock
              </span>
            </li>
          ))}
          {myProducts.length === 0 && <li className="text-gray-500">No products yet.</li>}
        </ul>
      </section>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Add a product</h2>
        <form onSubmit={onAdd} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">New product name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="rounded border px-3 py-2"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Description</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded border px-3 py-2"
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={createProduct.isPending}
            className="self-start rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {createProduct.isPending ? 'Adding…' : 'Add product'}
          </button>
        </form>
        <p className="mt-2 text-xs text-gray-400">New products start at stock 100, price $9.99.</p>
      </section>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/OwnerDashboardPage.test.tsx`
Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add marketplace-web/src/pages/OwnerDashboardPage.tsx marketplace-web/src/pages/OwnerDashboardPage.test.tsx
git commit -m "feat(marketplace-web): store-owner dashboard"
```

---

## Task 12: Admin panel (stores)

Scope (gateway-bounded): list stores, create a store + owner. No users list (no gateway endpoint).

**Files:**
- Replace: `marketplace-web/src/pages/AdminPage.tsx`
- Test: `marketplace-web/src/pages/AdminPage.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/pages/AdminPage.test.tsx`:
```tsx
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
      expect(JSON.parse(postCall![1].body)).toEqual({
        name: 'Globex',
        slug: 'globex',
        description: undefined,
        owner: { name: 'Hank', email: 'hank@globex.dev', password: 'password123' },
      });
    });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd marketplace-web && npx vitest run src/pages/AdminPage.test.tsx`
Expected: FAIL — stub renders `null`.

- [ ] **Step 3: Implement `AdminPage.tsx`**

```tsx
import { useState, type FormEvent } from 'react';
import { useStores, useCreateStore } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function AdminPage() {
  const { data: stores } = useStores();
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

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Admin · Stores</h1>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Stores</h2>
        <ul className="flex flex-col gap-2">
          {stores?.map((s) => (
            <li key={s.id} className="flex items-center justify-between border-b pb-2 text-sm">
              <span className="font-medium">{s.name}</span>
              <span className="text-gray-500">/{s.slug}</span>
            </li>
          ))}
          {stores && stores.length === 0 && <li className="text-gray-500">No stores yet.</li>}
        </ul>
      </section>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Create store + owner</h2>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Store name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Slug</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner name</span>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner email</span>
            <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Owner password</span>
            <input type="password" minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
          {created && <p className="text-sm text-green-700 sm:col-span-2">{created}</p>}
          <button
            type="submit"
            disabled={createStore.isPending}
            className="self-start rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:opacity-50 sm:col-span-2"
          >
            {createStore.isPending ? 'Creating…' : 'Create store'}
          </button>
        </form>
      </section>
    </div>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `cd marketplace-web && npx vitest run src/pages/AdminPage.test.tsx`
Expected: 2 passed.

- [ ] **Step 5: Full suite + build gate**

Run:
```bash
cd marketplace-web && npm test && npm run build
```
Expected: all suites pass; `tsc -b` clean; `dist/` written.

- [ ] **Step 6: Commit**

```bash
git add marketplace-web/src/pages/AdminPage.tsx marketplace-web/src/pages/AdminPage.test.tsx
git commit -m "feat(marketplace-web): admin store-management panel"
```

---

## Task 13: Containerization, compose wiring, docs

**Files:**
- Create: `marketplace-web/Dockerfile`
- Create: `marketplace-web/nginx.conf`
- Create: `marketplace-web/.dockerignore`
- Create: `marketplace-web/README.md`
- Modify: `docker-compose.yml` (add `marketplace-web` service)
- Modify: `README.md` (root — mark plan 5 done, add port row)

> **DOCKER FREEZE RULE:** Do NOT run `docker compose up --build` / `docker build` / `docker pull` in the foreground tool shell — it hangs the session. Build verification in Step 6 must use `run_in_background: true` + a Monitor, or be handed to the user to run in their terminal. (See `memory/docker-pulls-freeze-session`.)

- [ ] **Step 1: Create `nginx.conf`**

The container serves the built SPA and reverse-proxies `/api/*` to marketplace-api on the compose network, stripping the `/api` prefix (mirrors the Vite dev proxy).

```nginx
server {
    listen 3000;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # SPA client-side routing: fall back to index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Reverse-proxy API calls to the gateway, stripping the /api prefix.
    location /api/ {
        proxy_pass http://marketplace-api:4000/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> NOTE: `proxy_pass http://marketplace-api:4000/;` — the **trailing slash** is what strips `/api`. A request to `/api/products` proxies to `http://marketplace-api:4000/products`. Keep it.

- [ ] **Step 2: Create `Dockerfile`** (multi-stage: node build → nginx)

```dockerfile
# --- build stage ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json tsconfig.node.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

# --- runtime stage ---
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 3000
```

> NOTE: the default `nginx` image ships `/etc/nginx/conf.d/default.conf` listening on 80; overwriting it with our `listen 3000;` server is why we copy to that exact path.

- [ ] **Step 3: Create `.dockerignore`**

```
node_modules
dist
.DS_Store
*.local
```

- [ ] **Step 4: Add the `marketplace-web` service to `docker-compose.yml`**

Insert this service block alongside the other services (mirrors the `marketplace-api` block style; it only needs the gateway reachable, so it depends on `marketplace-api` being healthy):

```yaml
  marketplace-web:
    build: ./marketplace-web
    ports:
      - "3000:3000"
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:3000/ || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 10
    depends_on:
      marketplace-api:
        condition: service_healthy
```

> Verify placement: open `docker-compose.yml`, confirm the block sits at the same indentation (2 spaces) as `marketplace-api:` under `services:`, and that YAML still parses. Quick check: `docker compose config --quiet` (read-only validation, does NOT build — safe to run in foreground). Expected: no output, exit 0.

- [ ] **Step 5: Create `marketplace-web/README.md`**

```markdown
# marketplace-web

React + Vite single-page storefront for the polyglot marketplace. Talks **only** to the
marketplace-api gateway; the browser never calls the Go/Rust/Python services directly.

**Port:** 3000 · **Stack:** React 19, Vite, react-router 7, TanStack Query 5, Tailwind CSS v4

## API access (no CORS)

All requests go to the same origin under `/api/*` and are reverse-proxied to marketplace-api:
- **Dev:** Vite dev-server proxy (`/api` → `http://localhost:4000`), prefix stripped.
- **Container:** nginx `proxy_pass` (`/api/` → `http://marketplace-api:4000/`), prefix stripped.

This means marketplace-api needs no CORS middleware.

## Run (dev)

    # from repo root, backend up + seeded first:
    make up && make seed
    cd marketplace-web
    npm install
    npm run dev            # http://localhost:3000  (proxies /api -> :4000)

## Test

    npm test               # Vitest + Testing Library (jsdom); no backend needed

## Build / container

    npm run build          # tsc + vite build -> dist/
    # via compose (from repo root): docker compose up -d --build marketplace-web

## Seed logins (after `make seed`)

| Role | Email | Password |
|---|---|---|
| Admin | admin@marketplace.dev | admin12345 |
| Store owner | owner@acme.dev / owner@bolt.dev | owner12345 |
| Customer | customer@marketplace.dev | customer12345 |

## Features by role

- **Anyone:** browse products (price/stock, "Unavailable" when a specialist is down), product detail.
- **Customer:** register/login, place orders, order history, "You may also like" recommendations.
- **Store owner:** dashboard — view own products (price/stock read-only), create products, see own store's orders.
- **Admin:** stores panel — list stores, create store + owner.

## Scope limits (v1, gateway-bounded)

- **No live stock/price editing** in the owner dashboard — the gateway exposes no endpoint to set
  stock/price after creation (`POST /products` seeds stock=100, price=$9.99). Shown read-only.
- **No users list** in the admin panel — the gateway exposes no `GET /users` endpoint.

## Auth storage

JWT is kept in `localStorage` (`mw_token`) for demo simplicity. Production should prefer an
httpOnly cookie to mitigate XSS token theft.
```

- [ ] **Step 6: Update the root `README.md`**

Find the service/plan table and the port table. Mark plan 5 complete and add the web port. Apply edits matching the existing table format, e.g.:
- Status table row: `| 5 | marketplace-web | React + Vite :3000 | ✅ |`
- Port table row: `| marketplace-web | 3000 | storefront SPA (nginx, proxies /api → gateway) |`
- Quickstart: note `http://localhost:3000` is the storefront after `make up`.

(Match the actual column layout present in the root README; read it first and mirror the existing rows.)

- [ ] **Step 7: Validate compose config (foreground-safe, no build)**

Run: `docker compose config --quiet`
Expected: exit 0, no errors (YAML + service refs valid).

- [ ] **Step 8: Build + run the web container (BACKGROUND ONLY)**

> Per the freeze rule, run the build in the background and watch it; do NOT block the foreground shell. Either:
> - dispatch `docker compose up -d --build marketplace-web` with `run_in_background: true` and Monitor for the container reaching healthy / a build error, **or**
> - ask the user to run `docker compose up -d --build marketplace-web` in their own terminal and report back.

Verification once up (these are foreground-safe):
```bash
docker compose ps marketplace-web          # State = running/healthy
docker exec mono-repo-marketplace-web-1 wget -qO- http://localhost:3000/ | head -c 200   # serves index.html
docker exec mono-repo-marketplace-web-1 wget -qO- http://localhost:3000/api/products | head -c 200  # proxied JSON from gateway
```
Expected: HTML shell from `/`, and a JSON product array from `/api/products` (proves the nginx → gateway proxy works end-to-end).

- [ ] **Step 9: Commit**

```bash
git add marketplace-web/Dockerfile marketplace-web/nginx.conf marketplace-web/.dockerignore marketplace-web/README.md docker-compose.yml README.md
git commit -m "feat(marketplace-web): dockerize, wire compose service, update docs"
```

---

## Final verification (before finishing the branch)

- [ ] `cd marketplace-web && npm test` — all suites green.
- [ ] `cd marketplace-web && npm run build` — `tsc -b` clean, `dist/` written.
- [ ] `docker compose config --quiet` — compose valid.
- [ ] Web container builds (background) and `docker exec ... wget .../api/products` returns gateway JSON.
- [ ] Manual smoke (optional, user-driven in browser at http://localhost:3000): login as customer → browse → place order → see it in Orders → recommendations strip renders; login as owner → dashboard lists own products + order count; login as admin → stores panel lists + creates.
- [ ] Root README reflects plan 5 ✅ and the :3000 port.

Then finish via **superpowers:finishing-a-development-branch** (merge `feat/plan-5-marketplace-web` → `main` locally; no remote).

---

## Self-review notes (author check against spec §marketplace-web)

- ✅ Storefront product list across stores, detail, login/register, checkout (place order), order history — Tasks 6–9.
- ✅ Role-aware UI: owner dashboard (own products + store orders), admin panel (stores) — Tasks 11–12. RBAC enforced client-side via `ProtectedRoute` AND server-side by the gateway.
- ✅ Talks only to marketplace-api via same-origin `/api` proxy — Tasks 1 (dev) + 13 (prod).
- ✅ Port 3000 — Tasks 1, 13.
- ⚠️ Spec mentions "cart" — intentionally simplified to single-product order from the detail page (gateway `POST /orders` accepts a multi-item array; a multi-line cart UI is non-essential for exercising the backend and is omitted to keep scope minimal, consistent with "kept minimal — enough to exercise RBAC end-to-end"). Documented here as the one deliberate simplification.
- ⚠️ Spec mentions owner "manage stock/prices" and admin "users list" — both omitted because the merged gateway exposes no endpoints for them; documented in `marketplace-web/README.md` scope limits. Building them would require reopening marketplace-api, which the chosen no-gateway-change approach forbids.
