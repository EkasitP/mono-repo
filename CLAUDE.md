# CLAUDE.md — Marketplace Monorepo

Guidance for AI agents working in this repository (`/Users/treepope/app-workspace/mono-repo`).
This is a **polyglot microservices monorepo** — a multi-tenant e-commerce demo. Read this file
first, then the per-service notes below for whichever service you're editing.

> Full design rationale: `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md`.
> Per-service implementation plans live under `docs/superpowers/plans/`.

## What this repo is

Five services in five languages, each independently deployable with its own database and Dockerfile.
The browser talks **only** to the gateway; the gateway orchestrates the specialists over
**synchronous REST** (reads / owner writes) and one **asynchronous** `order.placed` event over RabbitMQ.

| Folder | Stack | Role | Host port | Datastore |
|---|---|---|---|---|
| `marketplace-api` | Node 22 + Express 5 + TypeScript | Auth, RBAC, stores, products, orders — **the gateway** | 4000 | Postgres (Prisma) + Redis |
| `inventory-api` | Go 1.25 (stdlib net/http) | Stock levels + `order.placed` consumer | 4001 | Postgres (sqlc + pgx) |
| `pricing-api` | Rust + axum | Prices + price history + `order.placed` consumer | 4002 | TimescaleDB (sqlx) |
| `recommendation-api` | Python 3.13 + FastAPI | Suggestions + `order.placed` consumer | 4003 | MongoDB (Beanie) |
| `marketplace-web` | React 19 + Vite 6 + TS | Storefront SPA | 3001 | — (talks to gateway via `/api`) |

## The rules that hold the system together

These are architectural invariants from the design spec. **Do not violate them without explicit approval** —
they are the whole point of the demo.

1. **No service reads another service's database.** Cross-service data flows only through (a) the gateway's
   REST calls or (b) the `order.placed` event. There are no shared DB connections and no cross-service imports.
2. **The browser talks only to `marketplace-api`.** `marketplace-web` calls a same-origin `/api/*` (proxied to
   the gateway). It must never call inventory/pricing/recommendation directly. The gateway aggregates their data.
3. **Multi-tenancy is `store_id` row-scoping.** Every tenant-owned row and every event item carries `store_id`.
   Keep it present in API responses and event payloads so downstream services stay tenant-aware.
4. **Specialist services do not validate JWTs (v1).** They trust the internal network and receive already-scoped
   data in params/events. Auth/RBAC lives in the gateway only.
5. **Graceful degradation over hard failure on reads.** If a specialist is down, the gateway returns an error
   with the service name (503) for actions that need it, and product browsing degrades — missing price/stock
   renders as "unavailable" rather than 500-ing the page.
6. **The order is committed before the event is published.** `POST /orders` writes to Postgres and returns `201`,
   *then* publishes `order.placed`. Consumers react asynchronously; RabbitMQ redelivers on nack. (v1 has no outbox,
   so a broker outage at publish time can drop the event — a known tradeoff, not a bug to "fix" silently.)

## The `order.placed` event contract

The single event in the system. Publisher: `marketplace-api` (`src/events/publisher.ts`).

- **Exchange:** `marketplace` — type `topic`, durable.
- **Routing key:** `order.placed`.
- **Per-consumer queues** (durable, one per service): `inventory.order.placed`, `pricing.order.placed`,
  `recommendation.order.placed`.
- **Publisher confirms** are used (the publisher awaits broker acks).
- **Payload** (note: camelCase on the wire):

```jsonc
{
  "orderId": "uuid",
  "userId": "uuid",
  "items": [
    { "productId": "uuid", "storeId": "uuid", "quantity": 3, "unitPrice": 9.99 }
  ]
}
```

What each consumer does with it: **inventory** decrements stock (clamped at 0, idempotent enough to replay);
**pricing** appends a sold-at `price_point` row; **recommendation** upserts a `purchases` doc (`$inc` quantity).
If you change this payload, you must update **all three** consumers + the publisher together.

## Running it locally

Everything is dockerized. From the repo root:

```bash
make up      # docker compose up -d --wait — builds + starts ALL services + infra, waits for healthchecks
make seed    # seed demo data (gateway seeds Postgres; also flushes Redis + Mongo purchases)
make down    # stop everything
```

- Storefront: **http://localhost:3001** · RabbitMQ management UI: **http://localhost:15672** (`guest`/`guest`).
- First build is slow (compiling Rust/Go/Node/Python/React images from scratch). `--wait` blocks until every
  container is healthy, so a successful `make up` means the stack is actually up.
- Health endpoints: `:4000/health`, `:4001/health`, `:4002/health`, `:4003/health` all return `{"status":"ok",...}`.

### Tests (per service — each needs its infra up)

```bash
make test                # marketplace-api  (vitest; wipes the gateway DB)
make test-inventory      # inventory-api    (go test -count=1 -p 1 ./...)
make test-pricing        # pricing-api      (cargo test -- --test-threads=1)
make test-recommendation # recommendation-api (.venv/bin/python -m pytest -q)
```

Tests hit **real** local datastores (no mocks of the DB layer in Go/Rust/Python). They are run **serially**
on purpose (`-p 1`, `--test-threads=1`, vitest `fileParallelism: false`) because they share a database.

### Port map (host)

Apps: web `3001`, gateway `4000`, inventory `4001`, pricing `4002`, recommendation `4003`.
Infra (host ports chosen to avoid clashing with native installs): postgres-marketplace `5433`,
postgres-inventory `5434`, timescale-pricing `5435`, mongo `27018`, redis `6380`,
rabbitmq `5672` (+ mgmt `15672`). There is exactly **one** Redis (`redis-marketplace`); only the gateway uses it.

## Before editing — orient yourself

1. Identify which service owns the change. A "booking field" type request often spans gateway + a specialist +
   the web app; if it's ambiguous, ask which service(s) before coding.
2. A change to the event payload, a shared status, or the gateway↔specialist REST contract is a **coordinated,
   multi-service change** — touch the publisher and all affected consumers in the same pass, and update tests.
3. Run commands from inside the service directory, not the repo root (except the `make` targets).
4. There is **no** root `package.json`, shared linter, or CI pipeline. Each service carries its own tooling.

---

## Per-service notes

### `marketplace-api` — Node + Express 5 gateway (port 4000)

- **Stack:** Express `5.1`, TypeScript (ESM, run via `tsx` — no build step), Prisma `6.8` (Postgres),
  `ioredis`, `amqplib` (ConfirmChannel), `jsonwebtoken` (HS256) + `bcryptjs`, `zod` for validation, `vitest` + `supertest`.
- **Scripts:** `npm run dev` (tsx watch), `npm test` (vitest — **wipes the DB**), `npm run seed`. No build/lint script.
- **Layout:** feature folders under `src/` (`auth/`, `products/`, `stores/`, `orders/`, `recommendations/`),
  with `clients/` (REST clients to the specialists, 2s timeout, return `null` on failure → caller degrades or 503s)
  and `events/publisher.ts`. Layering is **routes → clients → db/cache**; logic is inline in routes (no separate
  service/repository layer). Entry: `src/server.ts`; app factory: `src/app.ts`; env reads: `src/config.ts`.
- **DB:** Prisma schema at `prisma/schema.prisma`; migrations in `prisma/migrations/`. The Docker `CMD` runs
  `npx prisma migrate deploy` before starting. Locally use `npx prisma migrate dev` for new migrations.
- **Auth/RBAC:** `src/auth/jwt.ts` (`{ sub, role, storeId }`, 1-day HS256) + `src/auth/middleware.ts`
  (`requireAuth`, `requireRole(...roles)`). Roles: `ADMIN`, `STORE_OWNER`, `CUSTOMER`. STORE_OWNER is scoped to
  its own `storeId`; ADMIN is unrestricted.
- **Conventions:** validate with zod `.safeParse()` → `400` with issues; map Prisma `P2002` → `409`; success returns
  the domain object directly; errors return `{ "error": ... }`. Money is computed in integer cents then stored as
  `Decimal(12,2)`. Specialist writes (`upsertPrice`/`upsertStock`) are **best-effort** — never throw from them.
- **Tests** mock the `clients/*` and `events/publisher` modules via `vi.mock`, but use a real Postgres; `tests/helpers.ts`
  has `resetDb()` and factory helpers.

### `inventory-api` — Go stock service (port 4001)

- **Stack:** Go `1.25`, **stdlib `net/http`** with `http.NewServeMux` + `r.PathValue` (Go 1.22+ routing — no chi/gin),
  `pgx/v5` pool, **`sqlc`** for type-safe queries, `golang-migrate` for migrations, `amqp091-go`, `slog`, `testify`.
- **Build/run/test:** `go run ./cmd/server` · `go build -o inventory-api ./cmd/server` · `go test -count=1 -p 1 ./...`.
- **Layout:** entry `cmd/server/main.go`; `internal/` packages: `handler/` (HTTP), `consumer/` (RabbitMQ),
  `db/` (**sqlc-generated — do not hand-edit**), `dbconn/` (pgxpool, MaxConns=10), `migrate/` (runs migrations on
  startup; rewrites `postgresql://` → `pgx5://`). SQL sources: `query.sql` (sqlc input) + `migrations/*.sql`.
- **Regenerate queries** with `sqlc generate` after editing `query.sql`; never edit `internal/db/*.go` by hand.
- **Endpoints:** `GET /health`, `GET /stock/{productId}`, `PUT /stock/{productId}` (`{storeId, quantity}`).
- **Consumer:** queue `inventory.order.placed`, prefetch 10, atomic `DecrementStock` with `GREATEST(0, ...)`.
  Malformed msg → ack/discard; missing product → warn+skip; DB error → nack (retried on reconnect). Reconnects with backoff.
- **Conventions:** explicit `if err != nil`, wrap with `fmt.Errorf`, `errors.Is(pgx.ErrNoRows)`; `context.Context` first arg;
  access the DB through the `Querier` interface; structured `slog`. Tests use a real local Postgres (`TEST_DATABASE_URL`,
  defaults to `localhost:5434`) with truncation between tests.

### `pricing-api` — Rust + axum price service (port 4002)

- **Stack:** Rust edition 2021, `axum` 0.8, `tokio` (full), **`sqlx`** 0.9 (postgres, macros, migrate, uuid, chrono,
  rust_decimal) with **compile-time-checked** queries, `lapin` (AMQP), `rust_decimal`, `serde`, `tracing`,
  `anyhow` (app/consumer) + `thiserror` (HTTP `AppError`).
- **Build/run/test:** `cargo run` · `cargo build --release --locked` · `cargo test -- --test-threads=1`. No `build.rs`;
  migrations run at startup via the `sqlx::migrate!("./migrations")` macro.
- **Layout:** `src/main.rs` (startup: load env, build pool, run migrations, spawn consumer, serve, graceful shutdown);
  `src/lib.rs` (`build_router`, `AppState { PgPool }`); `handlers.rs`, `db.rs`, `models.rs`, `consumer.rs`,
  `errors.rs`. Single `PgPool` in `AppState`, cloned into the consumer task.
- **Endpoints:** `GET /health`, `GET /price/{id}`, `PUT /price/{id}` (`{store_id, price}`),
  `GET /price/{id}/history` (sold-at points, desc, ≤500).
- **DB / migrations** (`migrations/`): `0001` enables the **TimescaleDB** extension; `0002` `prices` (current price,
  PK `(product_id, store_id)`); `0003` `price_points` → a **hypertable** on `ts` with index `(product_id, ts DESC)`.
- **Consumer:** queue `pricing.order.placed`; for each item inserts a `price_point` (the sold-at `unit_price`). No
  dedup (duplicates → duplicate rows; upstream owns idempotency). Success → ack, DB error → nack, malformed → ack/discard.
- **Conventions:** HTTP errors via `AppError` (`thiserror` + `IntoResponse`); app code uses `anyhow::Result` + `?`;
  API JSON is camelCase via explicit `json!()`; tracing via `RUST_LOG`. **Dockerfile pins `bookworm`** (glibc 2.36)
  deliberately to match the build/runtime — don't bump to trixie without checking the glibc link.

### `recommendation-api` — Python + FastAPI service (port 4003)

- **Stack:** Python `3.13`, `fastapi` 0.136, `uvicorn[standard]`, **`beanie`** 2.1 (async Mongo ODM over `pymongo`
  `AsyncMongoClient`), **`aio-pika`** (async AMQP), `pydantic` 2 + `pydantic-settings`, `pytest` + `pytest-asyncio`.
  Everything is `async/await`. Deps in `requirements.txt` (no poetry/uv).
- **Setup/run/test:** `python -m venv .venv && .venv/bin/pip install -r requirements.txt`;
  dev `.venv/bin/python -m uvicorn app.main:app --port 4003 --reload`; tests `.venv/bin/python -m pytest -q`
  (`pytest.ini` sets `asyncio_mode = auto`).
- **Layout:** `app/main.py` (FastAPI app + lifespan that starts the consumer), `config.py` (BaseSettings),
  `models.py` (`Purchase` Beanie doc), `db.py` (`init_beanie`), `consumer.py`, `purchase.py` (`record_purchase` upsert),
  `recommender.py` (aggregation pipeline). Entry: `app.main:app`.
- **Endpoints:** `GET /health`, `GET /recommendations/{user_id}` → top-N products the user hasn't bought, scored by
  aggregate quantity (`TOP_N` env, default 5).
- **Mongo:** `purchases` collection; unique index `{user_id, product_id}`; `record_purchase` upserts with
  `$inc/$set/$setOnInsert` (idempotent). Recommendations via `$group/$match/$sort/$limit/$project`.
- **Consumer:** queue `recommendation.order.placed`, prefetch 10, `connect_robust`, `message.process()` (auto-ack);
  malformed → log+discard, no requeue. Idempotency relies on the Mongo upsert.
- **Env:** `MONGO_URL`, `MONGO_DB` (`recommendation`), `RABBITMQ_URL`, `TOP_N`. Port is hardcoded `4003` in the Dockerfile.

### `marketplace-web` — React 19 + Vite storefront (port 3001)

- **Stack:** React `19`, Vite `6`, TypeScript (strict), React Router `7`, **TanStack Query** `5` (server state),
  **Tailwind CSS `4`** via `@tailwindcss/vite` (no component lib, no CSS modules), `vitest` + Testing Library.
- **Scripts:** `npm run dev` (Vite on **3001**), `npm run build` (`tsc -b && vite build`), `npm run preview`, `npm test`.
- **Layout:** `src/` with `pages/`, `components/`, `hooks/queries.ts` (TanStack hooks + `qk` query-key factory),
  `lib/api.ts` (single `apiRequest<T>()` wrapper → all calls go to `/api`, Bearer token from `localStorage.mw_token`,
  throws `ApiError` with `.status`), `lib/types.ts`, and `auth/` + `cart/` React Contexts (state persisted under
  `mw_*` localStorage keys). Entry `main.tsx`, routes in `App.tsx`, `ProtectedRoute` for role gating.
- **API proxy:** dev → `vite.config.ts` proxies `/api` to `http://localhost:4000` (strips `/api`); prod → `nginx.conf`
  proxies `/api/` to `http://marketplace-api:4000/` and falls back to `index.html` for SPA routing. **No `VITE_` env vars** —
  the app is configured entirely in source; base URL is always `/api`.
- **Dockerfile** is multi-stage: Node 22 builds `dist/`, then nginx 1.27 serves it (container port 3000 → host 3001).
- **Conventions:** functional components + hooks; server state via TanStack Query (hooks return `{ data, isLoading, error }`
  and mutations invalidate the relevant query keys); styling with Tailwind utilities + the custom theme tokens in
  `index.css` (e.g. `rounded-card`, `shadow-card`, `--color-*`). Keep all backend access behind `lib/api.ts`.

## What this file is not

- Not a replacement for the design spec or the per-service `README.md`s — those go deeper.
- Not a list of every endpoint — read the route/handler files for the current surface.
- The workspace-root `CLAUDE.md` (`/Users/treepope/app-workspace/CLAUDE.md`) governs the *other* sibling projects and
  does not apply here; **this** repo is self-contained.
