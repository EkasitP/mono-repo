# HANDOFF — next = Plan 5 (marketplace-web) — updated 2026-06-14

Plan 4 is DONE. This doc now points at the remaining work: **plan 5, the React storefront**.

## 1. Project

Polyglot e-commerce demo monorepo. Repo: `/Users/oue/Documents/Oue_Data/Works/coding-projects/ekasit-scripts/mono-repo`. Goal: showcase an AI agent building 5 services across languages over REST + RabbitMQ.

Workflow: per-service plan in `docs/superpowers/plans/`, executed via **superpowers subagent-driven-development** (per task: implementer subagent → spec+quality review subagent → controller triages), finished via **finishing-a-development-branch** (merge to `main` locally; NO git remote).

## 2. Status — plans 1–4 DONE and merged to `main`

| Plan | Service | Stack | Status |
|---|---|---|---|
| 1 | marketplace-api | Node/Express/Prisma, gateway :4000 | ✅ merged |
| 2 | inventory-api | Go/sqlc/pgx, Postgres :4001 | ✅ merged |
| 3 | pricing-api | Rust/axum/sqlx, TimescaleDB :4002 | ✅ merged |
| 4 | recommendation-api | Python/FastAPI/Beanie, Mongo :4003 | ✅ merged |
| **5** | **marketplace-web** | **React + Vite storefront :3000** | **TODO** |

`main` HEAD ≈ `4396016` "chore: plan 4 complete". Full E2E works: browse shows price+stock, `POST /orders` → 201, stock decrements (Go), price point recorded (Rust), purchase recorded (Python), gateway `GET /recommendations` returns enriched suggestions.

**Plan 4 closing lesson (already fixed):** the recommendation consumer was fine; the bug was marketplace-api's publisher closing the AMQP connection before `publish` flushed (dropped seed/script events). Fixed with publisher confirms (`publishOrderPlaced` awaits broker ack). Don't reopen.

## 3. The gateway API the storefront consumes (all under marketplace-api :4000)

Browser talks ONLY to marketplace-api (never the Go/Rust/Python services directly). Key endpoints (see `marketplace-api/README.md` + `marketplace-api/src/*/routes.ts`):
- `POST /auth/register` (→ CUSTOMER), `POST /auth/login` → `{ token, user:{id,email,name,role,storeId} }`. JWT in `Authorization: Bearer`.
- `GET /stores`, `GET /products` (enriched: each has `price`, `stock`, `store{id,name,slug}`; price/stock may be null if a specialist is down), `GET /products/:id`.
- `POST /products`, `PATCH /products/:id` (ADMIN/STORE_OWNER), `POST /stores` (ADMIN), `PATCH /stores/:id`, `GET /stores/:id/orders` (owner/admin).
- `POST /orders` (CUSTOMER) `{ items:[{productId, quantity}] }` → 201 `{id,total,items,...}`; `GET /orders` (own orders).
- `GET /recommendations` (auth'd) → `[{productId, name, store, score}]` (enriched, degrades to []).
- RBAC roles: ADMIN / STORE_OWNER / CUSTOMER. CORS: check if marketplace-api enables CORS for the web origin (:3000) — it may NOT yet; plan 5 likely needs to add `cors` middleware to marketplace-api (small gateway change) OR Vite dev proxy.

## 4. Plan 5 — what to build (from the design spec, `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md` §marketplace-web)

React + Vite SPA, port 3000, talks only to marketplace-api. Minimal but exercises the system end-to-end + RBAC:
- Auth: register/login, store JWT, role-aware UI.
- Storefront: product grid across stores (name, store, price, stock, "unavailable" when null), product detail, place order (CUSTOMER), order history, a recommendations strip (`GET /recommendations`).
- Store-owner dashboard: manage own products/stock/prices, view own store's orders. Admin: stores + users list. Keep minimal — enough to demo RBAC.
- Likely stack choices to settle in the plan: React 19 + Vite, a data layer (fetch wrapper or TanStack Query), routing (react-router), minimal styling (plain CSS / Tailwind — ask user), token storage, and how to reach the API in dev (Vite proxy to :4000 vs CORS on the gateway). Dockerfile (node build → nginx or `vite preview`) + compose service `marketplace-web` on host 3000. Root README row → ✅ plan 5.

**Recommended start:** write the plan via the writing-plans skill. First do focused research on the React/Vite stack + decide the gray areas (styling, data-fetching lib, auth storage, dev API access, CORS-vs-proxy), surfacing 1–3 of those to the user via AskUserQuestion (mirror how plans 2–4 asked their key design forks). Then 10–13 TDD tasks, subagent-driven, on branch `feat/plan-5-marketplace-web`.

## 5. Environment quirks (also in `memory/` — loaded each session)

- **Docker freeze rule:** NEVER run `docker pull` / `compose up --build` / `build` in the foreground tool shell — it hangs/freezes the session. Run with `run_in_background: true` + a Monitor (watch for healthy / build error), or ask the user to run in their terminal. `docker exec`, `docker logs`, `docker ps`, start/stop, and cached `docker compose up -d --wait <svc>` in background are OK.
- **No broad FS search:** never Grep/find under `/Users`, `/root`, `~/Library/CloudStorage` (freezes). Scope to the repo.
- **curl hook:** the tool shell's `curl` to localhost is intercepted. Use `docker exec <c> curl/wget`, or a Node `fetch`/`tsx` script, for HTTP checks.
- **Node:** marketplace-api uses tsx (no build step), Vitest, `fileParallelism:false`. The web app will add its own Node toolchain (npm). Node 22 present.
- **Infra host ports (remapped to dodge native services):** marketplace-api 4000, inventory 4001, pricing 4002, recommendation 4003; postgres-marketplace 5433, postgres-inventory 5434, timescale-pricing 5435, redis-marketplace 6380, mongo-recommendation 27018, rabbitmq 5672/15672. marketplace-web → host **3000**.
- **Shared dev-DB / cache:** test suites wipe dev DBs + pollute the shared redis cache. After tests, `make seed` + `docker exec mono-repo-redis-marketplace-1 redis-cli flushall` before smoke-testing.
- **Toolchains:** Rust at `~/.cargo/bin` (source `~/.cargo/env`); Python via pyenv 3.12 for recommendation-api venv. (Plan 5 is JS — uses npm.)
- Run: `make up` / `make down` / `make seed` / `make test` (marketplace) / `make test-inventory` / `make test-pricing` / `make test-recommendation`.

## 6. Memory files
`docker-pulls-freeze-session`, `no-broad-fs-search`, `marketplace-infra-host-ports`, `rust-toolchain-path` (in `<repo>/.claude/.../memory/` via MEMORY.md).

## 7. Stack state
All 10 backend containers (plus an unrelated `open-webui`) running + healthy; DB seeded (6 products, stock+price 6/6, 4 demo purchases → recommendations populated). To start plan 5: `git status` clean on `main`; read the design spec §marketplace-web + `marketplace-api/README.md`; write the plan; execute on a new branch.
