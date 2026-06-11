# Marketplace Monorepo

Polyglot monorepo demo: a multi-tenant e-commerce platform.
See `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md` for the full design.

## Services

| Folder | Stack | Role | Port |
|---|---|---|---|
| `marketplace-api` | Node + Express | Auth, RBAC, stores, products, orders, gateway | 4000 |
| `inventory-api` | Go | Stock levels (plan 2) | 4001 |
| `pricing-api` | Rust + axum | Prices + history (plan 3) | 4002 |
| `recommendation-api` | Python + FastAPI | Suggestions (plan 4) | 4003 |
| `marketplace-web` | React + Vite | Storefront (plan 5) | 3000 |

## Quickstart

    make up      # start infra (Postgres, Redis, RabbitMQ)
    make seed    # seed demo data
    make test    # run all test suites
