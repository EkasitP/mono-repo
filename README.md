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

## Quickstart

    make up      # start infra (Postgres, Redis, RabbitMQ)
    make seed    # seed demo data
    make test    # run all test suites
    # storefront: http://localhost:3001  (after docker compose up marketplace-web)
