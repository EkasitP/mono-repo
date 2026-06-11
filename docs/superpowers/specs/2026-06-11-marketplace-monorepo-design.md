# Marketplace Monorepo — Design Spec

**Date:** 2026-06-11
**Status:** Approved pending user review

## Purpose

A polyglot monorepo demo/playground whose primary goal is to exercise and evaluate how well an AI coding agent (Claude Code) works across multiple languages and services in one repository. All services form one cohesive **multi-tenant** e-commerce app ("Marketplace") — multiple stores sell products on one platform — so that cross-service tasks (tracing a bug across Go and Node, adding a feature that touches three services) are genuinely meaningful.

## Repository Structure (flat)

```
mono-repo/
├── marketplace-web/        React (Vite) — storefront UI
├── marketplace-api/        Node.js (Express) — JWT auth, RBAC, stores, orders, API gateway
├── inventory-api/          Go — stock levels and reservations
├── pricing-api/            Rust (axum) — price calculation and history
├── recommendation-api/     Python (FastAPI) — product suggestions
├── docs/                   design specs and plans
├── docker-compose.yml      all services + databases + Redis + RabbitMQ
├── Makefile                up / down / seed / test targets
└── README.md               architecture overview and diagram
```

Naming convention: `-web` suffix = frontend, `-api` suffix = backend. The main pair carries the `marketplace-` prefix; specialist services keep short names. No nesting — five projects do not justify `apps/`/`services/` folders. If shared code emerges later, add a `shared/` folder then (YAGNI now).

## Multi-Tenancy

- **Tenant = store.** Multiple stores sell on the platform; each product belongs to exactly one store.
- **Model: shared schema, row-level tenancy.** Every tenant-owned row carries a `store_id` column (products, stock, price points, order line items). No schema-per-tenant or database-per-tenant — row-level keeps the demo simple and is the most common real-world pattern.
- **Scoping rule:** store-scoped users (owners) can only read/write rows matching their `store_id`; enforced in `marketplace-api` middleware. Customers browse across all stores. Platform admin sees everything.
- **Event payloads carry `store_id`** per line item so downstream services (inventory, pricing, recommendation) stay tenant-aware without calling back.

## RBAC

- **Account role:** each user account has a single `role` field.

| Role | Scope | Can do |
|---|---|---|
| `admin` | Platform | Manage all stores, users, products, orders; platform settings |
| `store_owner` | Own store (`store_id` on user) | Manage own store profile, products, stock, prices; view own store's orders |
| `customer` | Self | Browse all stores, cart, place orders, view own order history |

- **JWT claims:** `user_id`, `role`, `store_id` (null for admin/customer).
- **Enforcement:** middleware in `marketplace-api` — route guards declare required role(s); store-scoped routes additionally filter by the token's `store_id`. Specialist services do not validate JWT in v1 (internal network trust); they receive `store_id` in request params/events.
- **Seed data includes one user per role** (admin, two store owners, one customer) for immediate testing.

## Services

### marketplace-web (React + Vite)
- Storefront: product list (all stores), product detail, cart, login/register, checkout, order history.
- Role-aware UI: store owner dashboard (manage own products/stock/prices, view store orders); admin panel (stores and users list). Kept minimal — enough to exercise RBAC end-to-end.
- Talks **only** to `marketplace-api`. The browser never calls Go/Rust/Python services directly.
- Port: 3000.

### marketplace-api (Node.js + Express) — gateway
- JWT auth: register/login, bcrypt password hashing. Registration creates `customer`; store owners and admin created by admin (or seed).
- RBAC middleware (see RBAC section).
- Stores: CRUD (admin creates store + owner; owner edits own store profile).
- Product catalog (source of truth for products; each product has `store_id`).
- Orders: create order, list user orders; store-filtered order views for owners; all orders for admin. Line items carry `store_id`.
- Gateway role: aggregates price (pricing-api), stock (inventory-api), and recommendations (recommendation-api) into responses for the frontend.
- Publishes `order.placed` events to RabbitMQ.
- DB: PostgreSQL (users, stores, products, orders). Cache: own Redis.
- ORM: **Prisma** (schema file, migrations via `prisma migrate`).
- Port: 4000.

### inventory-api (Go)
- Stock level per product (rows carry `store_id`), stock reservation/decrement.
- Consumes `order.placed` → decrements stock.
- REST: get stock by product id; upsert stock (called by gateway on owner actions).
- DB: PostgreSQL (own instance). Cache: own Redis.
- Data access: **sqlc + pgx** (typed code generated from SQL); migrations via `golang-migrate`.
- Port: 4001.

### pricing-api (Rust + axum)
- Current price per product, price history (time-series; rows carry `store_id`).
- Consumes `order.placed` → records sold-at price point.
- REST: get price, get price history, set price (called by gateway on owner actions).
- DB: TimescaleDB (own instance; price points in a hypertable). Cache: own Redis.
- Data access: **sqlx** (async, compile-time checked SQL; raw SQL for Timescale functions); migrations via `sqlx migrate`.
- Port: 4002.

### recommendation-api (Python + FastAPI)
- "You may also like" per user, based on purchase history (simple co-occurrence logic — no ML).
- Consumes `order.placed` → records purchase for the user.
- REST: get recommendations by user id.
- DB: MongoDB. Cache: own Redis.
- Data access: **Beanie** (async ODM on Pydantic — pairs naturally with FastAPI). Schema-less; no migrations.
- Port: 4003.

### ORM / data-access summary

| Service | Store | Tool | Migrations |
|---|---|---|---|
| marketplace-api | Postgres | Prisma | prisma migrate |
| inventory-api | Postgres | sqlc + pgx | golang-migrate |
| pricing-api | TimescaleDB | sqlx | sqlx migrate |
| recommendation-api | MongoDB | Beanie | none (schema-less) |

Deliberately four different data-access paradigms (full ORM, SQL codegen, checked raw SQL, ODM) — tests agent adaptability across patterns.

## Communication

- **Synchronous:** REST/JSON. Frontend → marketplace-api only. marketplace-api → specialist services for reads and owner-initiated writes (stock/price updates).
- **Asynchronous:** RabbitMQ. Single event to start: `order.placed` (payload: order id, user id, line items with product id, store id, quantity, unit price). Three independent consumers (inventory, pricing, recommendation).
- Internal services are reachable only on the Docker network; they trust internal traffic (no service-to-service auth in v1 — documented limitation).

## Data Stores (per docker-compose)

| Container | Used by | Purpose |
|---|---|---|
| postgres-marketplace | marketplace-api | users, stores, products, orders |
| postgres-inventory | inventory-api | stock |
| timescale-pricing | pricing-api | price points (hypertable) |
| mongo-recommendation | recommendation-api | purchase events, recommendations |
| redis-marketplace / redis-inventory / redis-pricing / redis-recommendation | one per service | caching |
| rabbitmq | all backends | `order.placed` events |

Database-per-service: no service reads another service's database.

## Cross-Cutting

- **Auth:** JWT issued by marketplace-api; frontend stores token and sends `Authorization: Bearer`. Internal services do not validate JWT in v1.
- **Seed data:** `make seed` populates two stores, products per store, stock, prices, and one user per role across services.
- **Tests:** each service has its own test suite runnable in isolation (`make test` runs all): Vitest (web), Jest or node:test (Node), `go test`, `cargo test`, pytest. RBAC route guards covered by tests in marketplace-api.
- **Each service contains:** own Dockerfile, own README (role, port, endpoints, how to run/test), own dependency manifest.
- **Root README:** architecture diagram, event flow, port table, role table, quickstart (`make up && make seed`).

## Order Flow (happy path)

1. Customer logs in on marketplace-web → JWT from marketplace-api.
2. Browses products across stores → marketplace-api aggregates catalog + price + stock.
3. Places order (items may span stores) → marketplace-api writes order to Postgres, publishes `order.placed`.
4. inventory-api decrements stock; pricing-api records sold-at price; recommendation-api records purchase.
5. Customer sees order in history; store owners see their store's portion; recommendations update on next product view.

## Error Handling (v1 scope)

- Gateway returns 502-style errors with service name when a specialist service is down; product browsing degrades gracefully (missing price/stock shown as unavailable).
- Event consumers ack only after successful processing; RabbitMQ redelivers on failure. No dead-letter queue in v1.
- Out-of-stock: order rejected at placement time via synchronous stock check before publishing the event.
- Authorization failures: 401 (no/invalid token), 403 (role or store scope mismatch).

## Out of Scope (v1)

- Payments, shipping.
- Multiple roles per user, store staff role, per-permission grants (role field is a single string).
- Service-to-service auth, observability stack (Prometheus/Grafana), CI pipelines, contract tests.
- Kubernetes; docker-compose only.

## Decisions Log

- Flat structure over `apps/`/`services/` nesting — 5 projects, shorter paths.
- RabbitMQ over Redis pub/sub — first-class clients in all four backend languages; keeps Redis caching-only.
- One Redis container per service — mirrors database-per-service isolation.
- Products catalog lives in marketplace-api — single source of truth; specialists key off product id (+ store id).
- "Realistic demo" depth (option B) — full order flow with events, not a skeleton, not production-grade.
- Multi-tenancy via shared schema + `store_id` row-level scoping — simplest pattern that still exercises tenant isolation logic.
- RBAC as single account-role string (`admin` / `store_owner` / `customer`) — no permission matrix in v1.
- ORMs: Prisma (Node), sqlc+pgx (Go), sqlx (Rust), Beanie (Python) — deliberately different paradigms per language idiom.
