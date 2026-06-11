# marketplace-api

Node.js (Express 5 + TypeScript) gateway service. Owns auth, RBAC, stores, products, orders.

**Port:** 4000 · **DB:** PostgreSQL (Prisma) · **Cache:** Redis · **Events:** RabbitMQ (publishes `order.placed`)

## Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | Health check |
| POST | `/auth/register` | — | Register (always CUSTOMER) |
| POST | `/auth/login` | — | Login → JWT |
| GET | `/stores` | — | List stores |
| POST | `/stores` | ADMIN | Create store + owner user |
| PATCH | `/stores/:id` | ADMIN, own STORE_OWNER | Update store |
| GET | `/stores/:id/orders` | ADMIN, own STORE_OWNER | Store's order items |
| GET | `/products` | — | List products (enriched with price/stock, cached 30s) |
| GET | `/products/:id` | — | Product detail (enriched) |
| POST | `/products` | ADMIN, STORE_OWNER | Create product (owner: own store) |
| PATCH | `/products/:id` | ADMIN, own STORE_OWNER | Update product |
| POST | `/orders` | CUSTOMER | Place order (sync stock check, publishes `order.placed`) |
| GET | `/orders` | any authenticated | Own orders |

## JWT claims

`{ sub: userId, role: ADMIN | STORE_OWNER | CUSTOMER, storeId: string | null }`

## Run

    make up                  # infra first (repo root)
    npm install
    npx prisma migrate dev   # first time
    npm run dev              # http://localhost:4000

## Test

    npm test                 # needs infra up; wipes the database

## Seed

    npm run seed             # demo users/stores/products (see console output for logins)
