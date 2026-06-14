# HANDOFF — Plan 4 (recommendation-api) — 2026-06-14

Resume point for a fresh session. Read this top-to-bottom, then jump to **§5 THE BLOCKER**.

## 1. Project

Polyglot e-commerce demo monorepo. Repo: `/Users/oue/Documents/Oue_Data/Works/coding-projects/ekasit-scripts/mono-repo`. Purpose: exercise an AI agent across 5 services in different languages over REST + RabbitMQ.

Services (flat dirs): `marketplace-api` (Node/Express/Prisma, gateway, :4000), `inventory-api` (Go/sqlc/pgx, :4001), `pricing-api` (Rust/axum/sqlx/Timescale, :4002), `recommendation-api` (Python/FastAPI/Beanie/Mongo, :4003), `marketplace-web` (React, plan 5, not started).

Workflow used: superpowers skill chain — write a plan per service (`docs/superpowers/plans/`), execute via **subagent-driven-development** (per task: implementer subagent → spec+quality review subagent → controller triages), then **finishing-a-development-branch** (merge to `main` locally; no git remote).

## 2. Status

- **Plans 1–3 = DONE and merged to `main`** (marketplace-api, inventory-api, pricing-api). Full order flow works E2E: browse shows price+stock, `POST /orders` → 201, stock decrements (Go consumer), price point recorded (Rust consumer).
- **Plan 4 = IN PROGRESS** on branch **`feat/plan-4-recommendation-api`** (NOT merged). Plan doc: `docs/superpowers/plans/2026-06-14-plan-4-recommendation-api.md` (11 tasks).

### Plan 4 task status (all commits on the branch)
| Task | State | Commit |
|---|---|---|
| T1 mongo-recommendation infra + Makefile `test-recommendation` | ✅ | a5c1e43 |
| T2 FastAPI project + /health (pyenv 3.12 venv) | ✅ | aa29f62 |
| T3 Beanie `Purchase` model + db lifespan (used `await client.aclose()` — pymongo 4.17 close is async) | ✅ | 11e0f56 |
| T4 `record_purchase` ($inc upsert; Beanie 2.1 uses `get_pymongo_collection()` NOT get_motor_collection) | ✅ | 8af21e7 |
| T5 recommender aggregation + `GET /recommendations/{user_id}` (aggregate: `await collection.aggregate(p)` then `await cursor.to_list()`) | ✅ | 0144ef9 |
| T6 aio-pika consumer wired into lifespan | ✅ | adfe499 |
| T7 Dockerfile (python:3.13-slim) + compose service | ✅ | a5a779b |
| T8 gateway: recommendation client + `GET /recommendations` (enriched), config + compose env | ✅ | 852acd2 (marketplace 58/58) |
| consumer fix: logging.basicConfig + log all exceptions | ✅ | fda6894 |
| consumer fix: switch `queue.iterator()` → push `queue.consume(callback)` + `await asyncio.Future()` lifetime | ✅ | 4cea12c |
| **T9 seed demo purchases** | ⛔ BLOCKED (see §5) | — |
| **T10 READMEs + root status** | ⛔ pending | — |
| **T11 final verification** | ⛔ pending | — |

Reviews done: Python core T3–T6 reviewed ✅ compliant (consumer contract matches publisher). T8 accepted on passing tests.

## 3. Verified working (do NOT re-litigate)

- recommendation-api container builds + healthy; `GET /health`, `GET /recommendations/{id}` work.
- `pytest` 6/6 green (run: `cd recommendation-api && .venv/bin/python -m pytest -q`, needs mongo up).
- `record_purchase`, `handle_order`, recommender all **write correctly** — proven by direct `docker exec mono-repo-recommendation-api-1 python -c "...init_db(); await handle_order(...)"` (doc count increments) and by a host-venv repro of `start_consumer`.
- Gateway `/recommendations` enrichment + degrade-to-[] tested (marketplace suite 58/58).

## 4. Environment quirks (also in memory/ — see §7)

- **Docker freeze rule:** NEVER run `docker pull`/`compose up --build`/`build` in the foreground tool shell — it hangs/freezes. Run via `run_in_background: true` + a Monitor, or ask the user to run in their terminal. `docker exec`, `docker logs`, `docker ps`, start/stop, and instant `docker compose up -d --wait <svc>` for cached images are OK in background.
- **No broad FS search:** never Grep/find under `/Users`, `/root`, `~/Library/CloudStorage` (freezes). Scope to the repo.
- **Python:** host `python3` is 3.14 — Beanie 2.1 refuses (<3.14). Use **pyenv 3.12.13**: venv already at `recommendation-api/.venv` (created via `~/.pyenv/versions/3.12.13/bin/python -m venv .venv`). Use `.venv/bin/python` / `.venv/bin/python -m pytest`.
- **Rust:** cargo 1.96 at `~/.cargo/bin` (not on PATH) — `source "$HOME/.cargo/env"` first. (plan 3 only.)
- **Infra host ports (remapped to dodge native services):** postgres-marketplace **5433**, postgres-inventory **5434**, timescale-pricing **5435**, redis-marketplace **6380**, mongo-recommendation **27018**, rabbitmq 5672/15672, apis 4000/4001/4002/4003. Containers keep standard internal ports.
- **Shared dev-DB test pollution:** running test suites wipes/adds rows to the dev DBs and pollutes the shared redis cache; after tests, `make seed` + `docker exec mono-repo-redis-marketplace-1 redis-cli flushall` before smoke-testing.
- **curl hook:** the tool shell's `curl` to localhost is intercepted/redirected. Use `docker exec <c> curl/wget` or a `tsx`/`fetch` script for HTTP checks.
- Run commands: `make up` (all services), `make down`, `make seed`, `make test` (marketplace vitest), `make test-inventory` (go), `make test-pricing` (rust, source cargo env first), `make test-recommendation` (`.venv/bin/python -m pytest`).

## 5. THE BLOCKER — recommendation consumer never receives order.placed

**Symptom:** the recommendation-api container is healthy and logs `recommendation consumer ready on recommendation.order.placed`, but published `order.placed` events never reach `handle_order` — `recommendation` Mongo db `purchases` stays empty. No "recorded order" log, no exception log.

**Decisive evidence (the key clue):** STOP the consumer (`docker stop mono-repo-recommendation-api-1`), publish events, then `rabbitmqctl list_queues name messages` → **`recommendation.order.placed` = 0 messages**. So events are **NOT being routed to the queue at all** (the earlier "queue drains to 0" was because nothing ever arrives, not because it's consumed). The consumer code is therefore a red herring — the problem is broker **routing/binding**.

**The paradox to resolve:** `rabbitmqctl list_bindings | grep recommendation` shows the binding EXISTS and looks identical to the working inventory/pricing queues:
```
marketplace  exchange  recommendation.order.placed  queue  order.placed  []
```
Yet inventory.order.placed / pricing.order.placed DO receive `order.placed` (plans 2–3 verified: stock decrements, price points recorded). recommendation has the same exchange (`marketplace`), same routing key (`order.placed`), same topic type — but gets nothing.

**Publisher side (marketplace-api):** `src/events/publisher.ts` → `publishOrderPlaced()` publishes to exchange `marketplace`, routing key `order.placed`, via `config.rabbitUrl` (host default `amqp://guest:guest@localhost:5672`). Consumer declares exchange `marketplace` ExchangeType.TOPIC durable=True, queue `recommendation.order.placed` durable, bind key `order.placed`.

### Next debug steps (do these first, in order)
1. **Confirm the asymmetry is real.** Stop ALL three consumers (inventory-api, pricing-api, recommendation-api). Publish one `order.placed` from the host (tiny tsx using `marketplace-api/src/events/publisher.js`). Then `rabbitmqctl list_queues name messages` → which of inventory/pricing/recommendation `.order.placed` queues got a message? If inventory+pricing got 1 and recommendation got 0 → routing problem specific to recommendation's binding. If NONE got it → the host publisher path is broken (different exchange/vhost than the running services use).
2. **Inspect the exchange + bindings precisely:** `rabbitmqctl list_exchanges name type durable`; `rabbitmqctl list_bindings source_name destination_name routing_key` (filter source `marketplace`). Compare the recommendation binding byte-for-byte to inventory/pricing. Suspect: a stray/duplicate `marketplace` exchange, a vhost mismatch (publisher `amqp://...:5672` default vhost `/` vs consumer `amqp://guest:guest@rabbitmq:5672/` — both `/`, but double-check), or the recommendation binding pointing at a different exchange.
3. **Check the consumer's declared exchange durability/type vs the existing one.** If recommendation-api declared `marketplace` with a param that conflicts, RabbitMQ would normally 406 — but verify the consumer didn't silently bind to a freshly-named exchange. Read `recommendation-api/app/consumer.py` constants (EXCHANGE="marketplace", QUEUE, RKEY).
4. If routing is confirmed broken only for recommendation, the fix is likely a binding/declare detail in `app/consumer.py` (or re-declaring the exchange identically). Rebuild the container (background + Monitor) and verify: publish → `purchases` count increases + container logs show `recorded order ...`.

### Verify-the-fix command (after a candidate fix + rebuild)
```bash
docker exec mono-repo-mongo-recommendation-1 mongosh -u root -p example --quiet --eval "db.getSiblingDB('recommendation').purchases.deleteMany({})"
# publish a few order.placed from marketplace-api (tsx one-liner using ./src/events/publisher.js), then:
docker exec mono-repo-mongo-recommendation-1 mongosh -u root -p example --quiet --eval "print(db.getSiblingDB('recommendation').purchases.countDocuments())"   # expect > 0
docker logs --since 30s mono-repo-recommendation-api-1 | grep -iE 'recorded|consumer ready|exception'
```

## 6. Remaining work after the blocker

- **T9** seed demo purchases — already written in plan; verify `make seed` → "Published 4 demo purchase events" → `purchases` count ≥ 4. Commit `feat(marketplace-api): seed demo purchases for recommendations`. (NOTE: T9's seed.ts edit was NOT committed — the blocker stopped it; re-apply per plan T9 then verify.)
- **T10** `recommendation-api/README.md` + root README row (`✅ plan 4`). Commit.
- **T11** final verification: `make down && make up` (10 services), all 4 test suites, recommendations E2E (login customer → gateway `GET /recommendations` returns enriched non-empty list). Then completion marker commit.
- Optional final whole-branch review, then **finishing-a-development-branch** → merge `feat/plan-4-recommendation-api` to `main` (re-run suites on merged main, delete branch). User has chosen "merge to main locally" for every prior plan.
- Then **plan 5** = `marketplace-web` (React + Vite storefront) — write plan, execute. After that the demo is complete.

## 7. Memory files (loaded each session via MEMORY.md)
`docker-pulls-freeze-session`, `no-broad-fs-search`, `marketplace-infra-host-ports`, `rust-toolchain-path`. They encode the quirks in §4.

## 8. Stack state right now
All plan 1–3 containers + mongo-recommendation + recommendation-api are running (was healthy). Branch `feat/plan-4-recommendation-api` checked out, working tree: T9's seed.ts edit is NOT committed/applied (reverted at block). `git status` should be clean except possibly nothing. Verify with `git -C <repo> status` and `git log --oneline main..HEAD`.
