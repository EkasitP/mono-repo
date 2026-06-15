# marketplace-web

React + Vite single-page storefront for the polyglot marketplace. Talks **only** to the
marketplace-api gateway; the browser never calls the Go/Rust/Python services directly.

**Port:** host **3001** → container 3000 (host 3000 is taken by an unrelated `open-webui` container) · **Stack:** React 19, Vite, react-router 7, TanStack Query 5, Tailwind CSS v4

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
    npm run dev            # http://localhost:3001  (proxies /api -> :4000)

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
