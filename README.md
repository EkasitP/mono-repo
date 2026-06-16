# Marketplace Monorepo

Polyglot monorepo demo: a multi-tenant e-commerce platform.
See `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md` for the full design.

## Services

| Folder | Stack | Role | Port | Status |
|---|---|---|---|---|
| `marketplace-api` | Node + Express | Auth, RBAC, stores, products, orders, gateway | 4000 | ✅ plan 1 |
| `inventory-api` | Go | Stock levels + order.placed consumer | 4001 | ✅ plan 2 |
| `pricing-api` | Rust + axum | Prices + history + order.placed consumer | 4002 | ✅ plan 3 |
| `recommendation-api` | Python + FastAPI | Suggestions + order.placed consumer | 4003 | ✅ plan 4 |
| `marketplace-web` | React + Vite | Storefront | 3001 | ✅ plan 5 |

## Architecture

The browser talks **only** to `marketplace-api` (same-origin `/api`, proxied). The gateway
orchestrates the specialist services over two channels: **synchronous REST** for reads /
owner writes, and an **asynchronous** `order.placed` event over RabbitMQ. No service reads
another service's database.

```mermaid
flowchart TB
  browser["marketplace-web<br/>React · :3001"]
  gw["marketplace-api<br/>Node gateway · :4000"]
  inv["inventory-api<br/>Go · :4001"]
  prc["pricing-api<br/>Rust · :4002"]
  rec["recommendation-api<br/>Python · :4003"]
  mq{{"RabbitMQ<br/>topic: order.placed"}}
  pgM[("Postgres<br/>users/stores/products/orders")]
  pgI[("Postgres<br/>stock")]
  ts[("TimescaleDB<br/>price points")]
  mongo[("MongoDB<br/>purchases")]

  browser -->|"REST (same-origin /api)"| gw
  gw -->|"sync: stock read + check"| inv
  gw -->|"sync: price read"| prc
  gw -->|"sync: get recommendations"| rec
  gw -->|"publish order.placed"| mq
  mq -. "consume" .-> inv
  mq -. "consume" .-> prc
  mq -. "consume" .-> rec
  gw --- pgM
  inv --- pgI
  prc --- ts
  rec --- mongo
```

- **Solid arrows** = synchronous REST/JSON (gateway → specialist). **Dotted arrows** = async event consumers.
- **Browse** (`GET /products`): the gateway fans out to inventory + pricing **in parallel** and merges price/stock into each product (missing data degrades to "unavailable"). Recommendations are a separate `GET /recommendations` call.
- **Owner writes** (create product): the gateway provisions initial stock/price by calling inventory + pricing (best-effort).

## Order flow (`order.placed`)

A single checkout exercises **all five services** — sync price/stock first, then one event fans out to three independent consumers.

```mermaid
sequenceDiagram
  participant W as marketplace-web
  participant G as marketplace-api
  participant P as pricing-api
  participant I as inventory-api
  participant R as recommendation-api
  participant MQ as RabbitMQ

  W->>G: POST /orders { items }
  G->>P: GET price (sync)
  G->>I: GET stock (sync)
  alt insufficient stock / specialist down
    G-->>W: 409 / 503
  else ok
    G->>G: write order → Postgres
    G-->>W: 201 order
    G->>MQ: publish order.placed
    MQ--)I: decrement stock (Go)
    MQ--)P: record sold-at price point (Rust)
    MQ--)R: record purchase → updates recommendations (Python)
  end
```

The order is committed and the 201 returned **before** the event is published; the three
consumers react asynchronously (RabbitMQ redelivers on failure). The publisher awaits broker
acks (publisher confirms) so events are never dropped on connection close.

## Quickstart

    make up      # start infra (Postgres, Redis, RabbitMQ)
    make seed    # seed demo data
    make test    # run all test suites
    # storefront: http://localhost:3001  (after docker compose up marketplace-web)
