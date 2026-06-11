# Marketplace Monorepo — Design Spec

**Date:** 2026-06-11
**Status:** Approved pending user review

## Purpose

A polyglot monorepo demo/playground whose primary goal is to exercise and evaluate how well an AI coding agent (Claude Code) works across multiple languages and services in one repository. All services form one cohesive e-commerce-lite app ("Marketplace") so that cross-service tasks — tracing a bug across Go and Node, adding a feature that touches three services — are genuinely meaningful.

## Repository Structure (flat)

```
mono-repo/
├── marketplace-web/        React (Vite) — storefront UI
├── marketplace-api/        Node.js (Express) — JWT auth, orders, API gateway
├── inventory-api/          Go — stock levels and reservations
├── pricing-api/            Rust (axum) — price calculation and history
├── recommendation-api/     Python (FastAPI) — product suggestions
├── docs/                   design specs and plans
├── docker-compose.yml      all services + databases + Redis + RabbitMQ
├── Makefile                up / down / seed / test targets
└── README.md               architecture overview and diagram
```

Naming convention: `-web` suffix = frontend, `-api` suffix = backend. The main pair carries the `marketplace-` prefix; specialist services keep short names. No nesting — five projects do not justify `apps/`/`services/` folders. If shared code emerges later, add a `shared/` folder then (YAGNI now).

## Services

### marketplace-web (React + Vite)
- Storefront: product list, product detail, cart, login/register, checkout, order history.
- Talks **only** to `marketplace-api`. The browser never calls Go/Rust/Python services directly.
- Port: 3000.

### marketplace-api (Node.js + Express) — gateway
- JWT auth: register/login, bcrypt password hashing.
- Product catalog (source of truth for products).
- Orders: create order, list user orders.
- Gateway role: aggregates price (pricing-api), stock (inventory-api), and recommendations (recommendation-api) into responses for the frontend.
- Publishes `order.placed` events to RabbitMQ.
- DB: PostgreSQL (users, products, orders). Cache: own Redis.
- Port: 4000.

### inventory-api (Go)
- Stock level per product, stock reservation/decrement.
- Consumes `order.placed` → decrements stock.
- REST: get stock by product id.
- DB: PostgreSQL (own instance). Cache: own Redis.
- Port: 4001.

### pricing-api (Rust + axum)
- Current price per product, price history (time-series).
- Consumes `order.placed` → records sold-at price point.
- REST: get price, get price history.
- DB: TimescaleDB (own instance). Cache: own Redis.
- Port: 4002.

### recommendation-api (Python + FastAPI)
- "You may also like" per user, based on purchase history (simple co-occurrence logic — no ML).
- Consumes `order.placed` → records purchase for the user.
- REST: get recommendations by user id.
- DB: MongoDB. Cache: own Redis.
- Port: 4003.

## Communication

- **Synchronous:** REST/JSON. Frontend → marketplace-api only. marketplace-api → specialist services for reads.
- **Asynchronous:** RabbitMQ. Single event to start: `order.placed` (payload: order id, user id, line items with product id, quantity, unit price). Three independent consumers (inventory, pricing, recommendation).
- Internal services are reachable only on the Docker network; they trust internal traffic (no service-to-service auth in v1 — documented limitation).

## Data Stores (per docker-compose)

| Container | Used by | Purpose |
|---|---|---|
| postgres-marketplace | marketplace-api | users, products, orders |
| postgres-inventory | inventory-api | stock |
| timescale-pricing | pricing-api | price points (hypertable) |
| mongo-recommendation | recommendation-api | purchase events, recommendations |
| redis-marketplace / redis-inventory / redis-pricing / redis-recommendation | one per service | caching |
| rabbitmq | all backends | `order.placed` events |

Database-per-service: no service reads another service's database.

## Cross-Cutting

- **Auth:** JWT issued by marketplace-api; frontend stores token and sends `Authorization: Bearer`. Internal services do not validate JWT in v1.
- **Seed data:** `make seed` populates products, stock, prices, and a demo user across services.
- **Tests:** each service has its own test suite runnable in isolation (`make test` runs all): Vitest (web), Jest or node:test (Node), `go test`, `cargo test`, pytest.
- **Each service contains:** own Dockerfile, own README (role, port, endpoints, how to run/test), own dependency manifest.
- **Root README:** architecture diagram, event flow, port table, quickstart (`make up && make seed`).

## Order Flow (happy path)

1. User logs in on marketplace-web → JWT from marketplace-api.
2. Browses products → marketplace-api aggregates catalog + price + stock.
3. Places order → marketplace-api writes order to Postgres, publishes `order.placed`.
4. inventory-api decrements stock; pricing-api records sold-at price; recommendation-api records purchase.
5. User sees order in history; recommendations update on next product view.

## Error Handling (v1 scope)

- Gateway returns 502-style errors with service name when a specialist service is down; product browsing degrades gracefully (missing price/stock shown as unavailable).
- Event consumers ack only after successful processing; RabbitMQ redelivers on failure. No dead-letter queue in v1.
- Out-of-stock: order rejected at placement time via synchronous stock check before publishing the event.

## Out of Scope (v1)

- Payments, shipping, admin UI.
- Service-to-service auth, observability stack (Prometheus/Grafana), CI pipelines, contract tests.
- Kubernetes; docker-compose only.

## Decisions Log

- Flat structure over `apps/`/`services/` nesting — 5 projects, shorter paths.
- RabbitMQ over Redis pub/sub — first-class clients in all four backend languages; keeps Redis caching-only.
- One Redis container per service — mirrors database-per-service isolation.
- Products catalog lives in marketplace-api — single source of truth; specialists key off product id.
- "Realistic demo" depth (option B) — full order flow with events, not a skeleton, not production-grade.
