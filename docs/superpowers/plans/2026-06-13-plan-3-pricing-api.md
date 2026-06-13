# pricing-api (Rust + axum) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `pricing-api` (Rust) — a price service that serves current price + price history to the gateway, accepts price upserts, and records sold-at price points by consuming `order.placed` — then wire marketplace-api to provision prices so the FULL order flow works end-to-end (browse shows price+stock, `POST /orders` succeeds, stock decrements, a price point is recorded).

**Architecture:** A single-binary axum service (axum 0.8, sqlx 0.9 runtime queries, lapin RabbitMQ client, tokio) backed by its own **TimescaleDB** (`timescale-pricing`). It exposes `GET /price/:id`, `PUT /price/:id` (upsert), `GET /price/:id/history`, `GET /health`. A RabbitMQ consumer appends a price point (the sold-at `unitPrice`) to a TimescaleDB hypertable on each `order.placed`. marketplace-api is extended (gateway-driven upsert, same pattern as plan 2's stock): it best-effort-PUTs a price to pricing-api on product create and during seeding. All cross-service calls are best-effort. Money is `NUMERIC(12,2)`, carried as `rust_decimal::Decimal` with the `serde-float` feature so the JSON `price` field is a **number** (the gateway requires `typeof price === 'number'`).

**Tech Stack:** Rust (edition 2021), axum 0.8, sqlx 0.9 (postgres, runtime queries — NO compile-time DB), `sqlx::migrate!` embedded migrations, lapin 4 (RabbitMQ), tokio 1, rust_decimal 1 (`serde-float`), uuid 1, chrono 0.4, serde/serde_json, tracing. TimescaleDB (`timescale/timescaledb:latest-pg17`, host port 5435). pricing-api port 4002. marketplace-api side: TypeScript client + Vitest.

---

## Crate-version note (read before T2)

Versions below come from research dated 2026-06. Use **caret** deps (`"0.8"`, `"0.9"`, `"4"`, `"1"`) — let cargo resolve compatible latests. The router/query/consumer APIs used here are stable across recent versions. If a major (lapin 4, sqlx 0.9, axum 0.8) fails to resolve or compile, run `cargo build` (T2 does this first), adjust the version via `cargo add`, and note the deviation. **lapin:** if `"4"` is unavailable, fall back to `"2"` — the consumer API used (exchange_declare/queue_declare/queue_bind/basic_consume + ExchangeKind::Topic) is identical across 2.x–4.x.

**axum 0.8 specifics this plan depends on:**
- Path params use `{name}` syntax, NOT `:name`. Route: `/price/{product_id}`.
- Multiple methods on one path are chained on ONE `.route`: `.route("/price/{product_id}", get(h1).put(h2))`. Two separate `.route()` calls for the same path panic.
- Server is `axum::serve(listener, app).with_graceful_shutdown(fut).await`.
- `axum::body::to_bytes(body, limit)` (two args).

## Contracts locked by plans 1–2 (do not break)

- Gateway calls `GET {PRICING_API_URL}/price/{productId}` and reads a **numeric `price`** field; any non-2xx → "unavailable" (degrades to `null`). `GET /price/:id` must return JSON with `"price": <number>` on 200, 404 when unknown.
- marketplace-api publishes `order.placed` to exchange **`marketplace`** (topic, durable), key **`order.placed`**, body `{ "orderId", "userId", "items": [ { "productId", "storeId", "quantity", "unitPrice" } ] }`. The consumer records `unitPrice` per item as a sold-at price point.
- A product belongs to one store. `prices` PK = `(product_id, store_id)` (composite, mirrors plan-2 intent; the gateway looks up by product_id and a product has one store, so a `WHERE product_id` lookup returns the single row).
- **Once prices exist, `POST /orders` stops returning 503** — order placement calls `getPrice` (→ number) then `getStock`, both must be non-null. This plan is what unblocks the full order flow.
- Host ports in use: 5432 (native), 5433 (postgres-marketplace), 5434 (postgres-inventory), 6380 (redis-marketplace), 4000 (marketplace-api), 4001 (inventory-api), 5672/15672 (rabbitmq). pricing-api uses **5435** (timescale-pricing) and **4002** (pricing-api).

## File structure

```
pricing-api/
├── Cargo.toml  Cargo.lock  Dockerfile  .dockerignore
├── migrations/
│   ├── 0001_create_extension.sql
│   ├── 0002_create_prices.sql
│   └── 0003_create_price_points.sql
├── src/
│   ├── lib.rs        # pub modules + AppState + build_router (so tests can import)
│   ├── main.rs       # tokio main: pool, migrate, spawn consumer, serve
│   ├── db.rs         # PgPool init + query fns (get/upsert/history/insert_point)
│   ├── models.rs     # serde structs: Price, PriceInput, PricePoint, OrderPlacedEvent, OrderItem
│   ├── handlers.rs   # axum handlers: health, get_price, upsert_price, get_price_history
│   ├── consumer.rs   # lapin consumer loop + reconnect
│   └── errors.rs     # AppError -> IntoResponse
└── tests/
    ├── common.rs     # test pool helper
    ├── price_api.rs  # handler tests (real DB)
    └── consumer.rs   # price-point insert test (real DB)
```

marketplace-api files touched (gateway-driven price upsert):
- `marketplace-api/src/clients/pricing.ts` — add `upsertPrice`
- `marketplace-api/src/products/routes.ts` — POST best-effort upsertPrice
- `marketplace-api/src/seed.ts` — push prices for seeded products
- `marketplace-api/tests/products.test.ts` — mock + assert
- `docker-compose.yml`, `Makefile`, `README.md`, `pricing-api/README.md`

---

### Task 1: Infra — timescale-pricing + Makefile

**Files:** Modify `docker-compose.yml`, `Makefile`

- [ ] **Step 1: Add `timescale-pricing` service** to `docker-compose.yml`, after `inventory-api` and before the `volumes:` block:

```yaml
  timescale-pricing:
    image: timescale/timescaledb:latest-pg17
    environment:
      POSTGRES_USER: pricing
      POSTGRES_PASSWORD: pricing
      POSTGRES_DB: pricing
    # Host port 5435 — clear of 5432/5433/5434.
    ports:
      - "5435:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pricing -d pricing"]
      interval: 5s
      timeout: 3s
      retries: 10
    volumes:
      - pgdata-pricing:/var/lib/postgresql/data
```

> `pricing` is created as a superuser by the postgres image, which is required to `CREATE EXTENSION timescaledb` and call `create_hypertable`.

- [ ] **Step 2: Add the volume** — in the `volumes:` block add `pgdata-pricing:`:

```yaml
volumes:
  pgdata-marketplace:
  rabbitmq-data:
  pgdata-inventory:
  pgdata-pricing:
```

- [ ] **Step 3: Makefile** — add target + `.PHONY`:

```makefile
.PHONY: up down seed test test-inventory test-pricing
```
Append (recipe line is a literal TAB):
```makefile
test-pricing:
	cd pricing-api && cargo test -- --test-threads=1
```

- [ ] **Step 4: Bring up the DB** — `docker compose up -d --wait timescale-pricing` → healthy on `0.0.0.0:5435->5432`. (Controller may run this in background.)

- [ ] **Step 5: Commit**
```bash
git add docker-compose.yml Makefile
git commit -m "feat(pricing-api): timescale-pricing service and test target"
```

---

### Task 2: Cargo project + health endpoint

**Files:** Create `pricing-api/Cargo.toml`, `pricing-api/src/lib.rs`, `pricing-api/src/main.rs`, `pricing-api/src/handlers.rs`, `pricing-api/tests/price_api.rs`, `pricing-api/.gitignore`

- [ ] **Step 1: `pricing-api/Cargo.toml`**

```toml
[package]
name = "pricing-api"
version = "0.1.0"
edition = "2021"

[dependencies]
axum = "0.8"
tokio = { version = "1", features = ["full"] }
sqlx = { version = "0.9", features = ["runtime-tokio", "postgres", "macros", "migrate", "uuid", "chrono", "rust_decimal"] }
rust_decimal = { version = "1", features = ["serde-float"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
uuid = { version = "1", features = ["v4", "serde"] }
chrono = { version = "0.4", features = ["serde"] }
lapin = "4"
futures-lite = "2"
tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["env-filter"] }
anyhow = "1"
thiserror = "2"
dotenvy = "0.15"

[dev-dependencies]
tower = { version = "0.5", features = ["util"] }
```

> Cargo auto-detects both a lib (`src/lib.rs`, crate `pricing_api`) and a bin (`src/main.rs`, `pricing-api`) when both files exist — no explicit `[lib]`/`[[bin]]` needed.

- [ ] **Step 2: `pricing-api/.gitignore`**
```
/target
```
(Confirm the repo root `.gitignore` already ignores `target/`; this is belt-and-suspenders. `Cargo.lock` IS committed — this is a binary.)

- [ ] **Step 3: Create the failing test `pricing-api/tests/price_api.rs`** (health only for now):
```rust
use axum::body::Body;
use axum::http::{Request, StatusCode};
use tower::ServiceExt; // oneshot

#[tokio::test]
async fn health_ok() {
    let app = pricing_api::build_router_health_only();
    let resp = app
        .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 1024).await.unwrap();
    let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["status"], "ok");
    assert_eq!(json["service"], "pricing-api");
}
```

> Task 2 ships a DB-free `build_router_health_only()` so this test needs no database. Task 4 introduces the full `build_router(state)` with the DB-backed routes.

- [ ] **Step 4: `pricing-api/src/handlers.rs`** (health only):
```rust
use axum::response::Json;
use serde_json::json;

pub async fn health() -> Json<serde_json::Value> {
    Json(json!({ "status": "ok", "service": "pricing-api" }))
}
```

- [ ] **Step 5: `pricing-api/src/lib.rs`**:
```rust
pub mod handlers;

use axum::{routing::get, Router};

/// DB-free router with only /health (used by the Task 2 health test).
pub fn build_router_health_only() -> Router {
    Router::new().route("/health", get(handlers::health))
}
```

- [ ] **Step 6: `pricing-api/src/main.rs`** (minimal — serves health; DB wiring lands in T8):
```rust
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt().with_env_filter(
        tracing_subscriber::EnvFilter::try_from_default_env()
            .unwrap_or_else(|_| "info".into()),
    ).init();

    let port = std::env::var("PORT").unwrap_or_else(|_| "4002".into());
    let app = pricing_api::build_router_health_only();
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("pricing-api listening on :{port}");
    axum::serve(listener, app).await?;
    Ok(())
}
```

- [ ] **Step 7: Build + test** — `cd pricing-api && cargo test` → compiles (resolving the dep versions — fix any version issues here per the crate-version note) and `health_ok` PASSES. Capture. This is also where you confirm the toolchain builds the whole dep tree.

- [ ] **Step 8: Commit**
```bash
git add pricing-api/Cargo.toml pricing-api/Cargo.lock pricing-api/.gitignore pricing-api/src pricing-api/tests
git commit -m "feat(pricing-api): cargo project and health endpoint"
```

---

### Task 3: Migrations + DB pool

**Files:** Create `pricing-api/migrations/000{1,2,3}_*.sql`, `pricing-api/src/db.rs`; modify `pricing-api/src/lib.rs`

- [ ] **Step 1: `migrations/0001_create_extension.sql`**
```sql
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;
```

- [ ] **Step 2: `migrations/0002_create_prices.sql`**
```sql
CREATE TABLE IF NOT EXISTS prices (
    product_id  UUID          NOT NULL,
    store_id    UUID          NOT NULL,
    amount      NUMERIC(12,2) NOT NULL,
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, store_id)
);
```

- [ ] **Step 3: `migrations/0003_create_price_points.sql`**
```sql
CREATE TABLE IF NOT EXISTS price_points (
    ts          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    product_id  UUID          NOT NULL,
    store_id    UUID          NOT NULL,
    amount      NUMERIC(12,2) NOT NULL
);

SELECT create_hypertable('price_points', 'ts', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS price_points_product_time
    ON price_points (product_id, ts DESC);
```

- [ ] **Step 4: `pricing-api/src/db.rs`** (pool only for now):
```rust
use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

pub async fn create_pool(database_url: &str) -> anyhow::Result<PgPool> {
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect(database_url)
        .await?;
    Ok(pool)
}
```

- [ ] **Step 5: Export `db` from lib** — add to `src/lib.rs`:
```rust
pub mod db;
```

- [ ] **Step 6: Verify migrations apply** to timescale-pricing (sanity). Write a throwaway test `pricing-api/tests/migrate_smoke.rs`:
```rust
#[tokio::test]
async fn migrations_apply() {
    let url = std::env::var("TEST_DATABASE_URL")
        .unwrap_or_else(|_| "postgres://pricing:pricing@localhost:5435/pricing".into());
    let pool = pricing_api::db::create_pool(&url).await.unwrap();
    sqlx::migrate!("./migrations").run(&pool).await.unwrap();
    let row: (i64,) = sqlx::query_as("SELECT count(*) FROM prices")
        .fetch_one(&pool).await.unwrap();
    assert_eq!(row.0, 0);
}
```
Run: `cd pricing-api && cargo test --test migrate_smoke -- --test-threads=1` → PASS (requires timescale-pricing up on 5435). Capture. Keep this file (it's a real smoke test).

- [ ] **Step 7: Commit**
```bash
git add pricing-api/migrations pricing-api/src/db.rs pricing-api/src/lib.rs pricing-api/tests/migrate_smoke.rs pricing-api/Cargo.lock
git commit -m "feat(pricing-api): timescale migrations and pg pool"
```

---

### Task 4: models + GET /price/:id + full router

**Files:** Create `pricing-api/src/models.rs`, `pricing-api/src/errors.rs`; modify `pricing-api/src/db.rs`, `pricing-api/src/lib.rs`, `pricing-api/src/handlers.rs`, `pricing-api/tests/price_api.rs`

- [ ] **Step 1: `pricing-api/src/models.rs`**
```rust
use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Price {
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub amount: Decimal,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct PriceInput {
    pub store_id: Uuid,
    pub price: Decimal,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct PricePoint {
    pub ts: DateTime<Utc>,
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub amount: Decimal,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderItem {
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub quantity: i64,
    pub unit_price: Decimal,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderPlacedEvent {
    pub order_id: String,
    pub user_id: String,
    pub items: Vec<OrderItem>,
}
```

> `order_id`/`user_id` are `String` (the publisher sends uuid strings, but recommendation/decoding robustness is easier as String; pricing only needs the items). `quantity` is `i64` (unused by pricing but present in payload).

- [ ] **Step 2: `pricing-api/src/errors.rs`**
```rust
use axum::{http::StatusCode, response::{IntoResponse, Json, Response}};
use serde_json::json;

#[derive(thiserror::Error, Debug)]
pub enum AppError {
    #[error("not found")]
    NotFound,
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, msg) = match &self {
            AppError::NotFound => (StatusCode::NOT_FOUND, "not found"),
            AppError::Sqlx(_) => (StatusCode::INTERNAL_SERVER_ERROR, "database error"),
        };
        (status, Json(json!({ "error": msg }))).into_response()
    }
}
```

- [ ] **Step 3: Add query fns to `pricing-api/src/db.rs`**
```rust
use uuid::Uuid;
use crate::models::{Price, PricePoint};

pub async fn get_price(pool: &PgPool, product_id: Uuid) -> sqlx::Result<Option<Price>> {
    sqlx::query_as::<_, Price>(
        "SELECT product_id, store_id, amount, updated_at FROM prices WHERE product_id = $1 LIMIT 1",
    )
    .bind(product_id)
    .fetch_optional(pool)
    .await
}
```
(Add `use crate::models::PricePoint;` is included above for later tasks; if the compiler warns it's unused now, add the other query fns in T5/T6 which use it, or add `#[allow(unused)]` — simpler: only import what each task uses. For T4 import just `Price`.)

Corrected T4 import line for db.rs: `use crate::models::Price;`

- [ ] **Step 4: Replace `pricing-api/src/handlers.rs`** with health + get_price:
```rust
use axum::{extract::{Path, State}, response::Json};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::{db, errors::AppError, AppState};

pub async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "service": "pricing-api" }))
}

pub async fn get_price(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    match db::get_price(&state.pool, product_id).await? {
        Some(p) => Ok(Json(json!({
            "productId": p.product_id,
            "storeId": p.store_id,
            "price": p.amount,
        }))),
        None => Err(AppError::NotFound),
    }
}
```

- [ ] **Step 5: Replace `pricing-api/src/lib.rs`** with full state + router:
```rust
pub mod db;
pub mod errors;
pub mod handlers;
pub mod models;

use axum::{routing::get, Router};
use sqlx::PgPool;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
}

pub fn build_router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(handlers::health))
        .route("/price/{product_id}", get(handlers::get_price))
        .with_state(state)
}

/// DB-free router with only /health (Task 2 health test).
pub fn build_router_health_only() -> Router {
    Router::new().route("/health", get(handlers::health))
}
```

- [ ] **Step 6: `pricing-api/tests/common.rs`**
```rust
use sqlx::{postgres::PgPoolOptions, PgPool};

pub async fn test_pool() -> PgPool {
    let url = std::env::var("TEST_DATABASE_URL")
        .unwrap_or_else(|_| "postgres://pricing:pricing@localhost:5435/pricing".into());
    let pool = PgPoolOptions::new().max_connections(4).connect(&url).await
        .expect("test DB connect");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrate");
    pool
}
```

- [ ] **Step 7: Replace `pricing-api/tests/price_api.rs`** — health + GET /price (found via direct insert / not-found / bad-uuid). Tests isolate via random UUIDs (no truncation needed):
```rust
mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use serde_json::Value;
use tower::ServiceExt;
use uuid::Uuid;

use pricing_api::{build_router, AppState};

#[tokio::test]
async fn health_ok() {
    let pool = common::test_pool().await;
    let app = build_router(AppState { pool });
    let resp = app.oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
}

#[tokio::test]
async fn get_price_found_and_missing() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    sqlx::query("INSERT INTO prices(product_id, store_id, amount) VALUES ($1,$2,$3)")
        .bind(pid).bind(sid).bind(rust_decimal::Decimal::new(1299, 2)) // 12.99
        .execute(&pool).await.unwrap();

    let app = build_router(AppState { pool });

    // found -> price is a JSON number
    let resp = app.clone()
        .oneshot(Request::builder().uri(format!("/price/{pid}")).body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert!(json["price"].is_number(), "price must be a JSON number");
    assert_eq!(json["price"].as_f64().unwrap(), 12.99);

    // missing -> 404
    let resp = app.clone()
        .oneshot(Request::builder().uri(format!("/price/{}", Uuid::new_v4())).body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);

    // bad uuid -> 400 (axum Path<Uuid> rejects)
    let resp = app
        .oneshot(Request::builder().uri("/price/not-a-uuid").body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
}
```

Add `rust_decimal` to `[dev-dependencies]` in Cargo.toml (the test uses `rust_decimal::Decimal::new`): it's already a normal dependency, so it's available to tests — no dev-dep needed.

- [ ] **Step 8: Run** — `cd pricing-api && cargo test -- --test-threads=1` → PASS (health_ok, get_price_found_and_missing, migrations_apply). Capture. Note: axum `Path<Uuid>` returns 400 on an unparseable uuid — confirm the bad-uuid assertion holds; if axum returns a different 4xx, adjust the assertion to match actual axum 0.8 behavior and note it.

- [ ] **Step 9: Commit**
```bash
git add pricing-api/src pricing-api/tests pricing-api/Cargo.toml pricing-api/Cargo.lock
git commit -m "feat(pricing-api): GET /price/:id with timescale-backed model"
```

---

### Task 5: PUT /price/:id (upsert)

**Files:** Modify `pricing-api/src/db.rs`, `pricing-api/src/handlers.rs`, `pricing-api/src/lib.rs`, `pricing-api/tests/price_api.rs`

- [ ] **Step 1: Add the failing test** to `tests/price_api.rs`:
```rust
#[tokio::test]
async fn put_price_upserts() {
    let pool = common::test_pool().await;
    let app = build_router(AppState { pool });
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();

    let put = |app: axum::Router, body: String| async move {
        app.oneshot(Request::builder().method("PUT")
            .uri(format!("/price/{pid}"))
            .header("content-type", "application/json")
            .body(Body::from(body)).unwrap()).await.unwrap()
    };

    let resp = put(app.clone(), format!(r#"{{"storeId":"{sid}","price":5.50}}"#)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["price"].as_f64().unwrap(), 5.50);

    // upsert again -> updates
    let resp = put(app.clone(), format!(r#"{{"storeId":"{sid}","price":7.25}}"#)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["price"].as_f64().unwrap(), 7.25);
}
```

- [ ] **Step 2: Run → FAIL** (no PUT route). `cd pricing-api && cargo test --test price_api -- --test-threads=1` (compile error / 405). Capture.

- [ ] **Step 3: Add `upsert_price` to `db.rs`**
```rust
use crate::models::PriceInput;

pub async fn upsert_price(pool: &PgPool, product_id: Uuid, input: PriceInput) -> sqlx::Result<Price> {
    sqlx::query_as::<_, Price>(
        "INSERT INTO prices (product_id, store_id, amount, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (product_id, store_id)
         DO UPDATE SET amount = EXCLUDED.amount, updated_at = now()
         RETURNING product_id, store_id, amount, updated_at",
    )
    .bind(product_id).bind(input.store_id).bind(input.price)
    .fetch_one(pool).await
}
```

- [ ] **Step 4: Add the handler** to `handlers.rs` (the request body is extracted with `axum::Json`; the existing `use axum::...::Json` for responses is reused — no new import needed):
```rust
pub async fn upsert_price(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
    axum::Json(input): axum::Json<crate::models::PriceInput>,
) -> Result<Json<Value>, AppError> {
    let p = db::upsert_price(&state.pool, product_id, input).await?;
    Ok(Json(json!({
        "productId": p.product_id,
        "storeId": p.store_id,
        "price": p.amount,
    })))
}
```

- [ ] **Step 5: Register PUT** in `lib.rs` — chain it on the existing route (axum 0.8 requires methods on one `.route`):
```rust
        .route("/price/{product_id}", get(handlers::get_price).put(handlers::upsert_price))
```
(Replace the existing `get(handlers::get_price)` line for that path. Add `use axum::routing::put;` OR use the method-chaining form `get(...).put(...)` which needs only `get` imported plus `.put` method — `MethodRouter::put` is available without importing `put`.)

- [ ] **Step 6: Run → PASS** — `cd pricing-api && cargo test -- --test-threads=1`. Capture.

- [ ] **Step 7: Commit**
```bash
git add pricing-api/src pricing-api/tests
git commit -m "feat(pricing-api): PUT /price/:id upsert"
```

---

### Task 6: GET /price/:id/history

**Files:** Modify `pricing-api/src/db.rs`, `pricing-api/src/handlers.rs`, `pricing-api/src/lib.rs`, `pricing-api/tests/price_api.rs`

- [ ] **Step 1: Add the failing test** to `tests/price_api.rs`:
```rust
#[tokio::test]
async fn price_history_returns_points_desc() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    for cents in [1000i64, 1100, 1200] {
        sqlx::query("INSERT INTO price_points(product_id, store_id, amount) VALUES ($1,$2,$3)")
            .bind(pid).bind(sid).bind(rust_decimal::Decimal::new(cents, 2))
            .execute(&pool).await.unwrap();
    }
    let app = build_router(AppState { pool });
    let resp = app.oneshot(Request::builder()
        .uri(format!("/price/{pid}/history")).body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 8192).await.unwrap();
    let arr: Vec<Value> = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(arr.len(), 3);
    assert!(arr[0]["price"].is_number());
}
```

- [ ] **Step 2: Run → FAIL** (no route). Capture.

- [ ] **Step 3: Add `get_price_history` to `db.rs`**
```rust
use crate::models::PricePoint;

pub async fn get_price_history(pool: &PgPool, product_id: Uuid) -> sqlx::Result<Vec<PricePoint>> {
    sqlx::query_as::<_, PricePoint>(
        "SELECT ts, product_id, store_id, amount FROM price_points
         WHERE product_id = $1 ORDER BY ts DESC LIMIT 500",
    )
    .bind(product_id)
    .fetch_all(pool).await
}
```

- [ ] **Step 4: Add the handler** to `handlers.rs`
```rust
pub async fn get_price_history(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let points = db::get_price_history(&state.pool, product_id).await?;
    let body: Vec<Value> = points.iter()
        .map(|p| json!({ "ts": p.ts, "price": p.amount }))
        .collect();
    Ok(Json(json!(body)))
}
```

- [ ] **Step 5: Register the route** in `lib.rs`:
```rust
        .route("/price/{product_id}/history", get(handlers::get_price_history))
```

- [ ] **Step 6: Run → PASS** — `cargo test -- --test-threads=1`. Capture.

- [ ] **Step 7: Commit**
```bash
git add pricing-api/src pricing-api/tests
git commit -m "feat(pricing-api): GET /price/:id/history"
```

---

### Task 7: order.placed consumer (record price points)

**Files:** Create `pricing-api/src/consumer.rs`, `pricing-api/tests/consumer.rs`; modify `pricing-api/src/db.rs`, `pricing-api/src/lib.rs`

- [ ] **Step 1: Add `insert_price_point` to `db.rs`**
```rust
use rust_decimal::Decimal;

pub async fn insert_price_point(pool: &PgPool, product_id: Uuid, store_id: Uuid, amount: Decimal) -> sqlx::Result<()> {
    sqlx::query("INSERT INTO price_points (ts, product_id, store_id, amount) VALUES (now(), $1, $2, $3)")
        .bind(product_id).bind(store_id).bind(amount)
        .execute(pool).await?;
    Ok(())
}
```

- [ ] **Step 2: Create the failing test `pricing-api/tests/consumer.rs`**
```rust
mod common;

use pricing_api::{consumer::apply_event, db};
use pricing_api::models::{OrderItem, OrderPlacedEvent};
use uuid::Uuid;

#[tokio::test]
async fn apply_event_records_a_point_per_item() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    let ev = OrderPlacedEvent {
        order_id: "o1".into(),
        user_id: "u1".into(),
        items: vec![OrderItem {
            product_id: pid, store_id: sid, quantity: 2,
            unit_price: rust_decimal::Decimal::new(999, 2), // 9.99
        }],
    };
    apply_event(&pool, &ev).await.unwrap();

    let n: (i64,) = sqlx::query_as("SELECT count(*) FROM price_points WHERE product_id = $1")
        .bind(pid).fetch_one(&pool).await.unwrap();
    assert_eq!(n.0, 1);
    let _ = db::get_price; // keep db import used
}
```

- [ ] **Step 3: Run → FAIL** (no `consumer` module). Capture.

- [ ] **Step 4: Create `pricing-api/src/consumer.rs`**
```rust
use futures_lite::StreamExt;
use lapin::{options::*, types::FieldTable, Connection, ConnectionProperties, ExchangeKind};
use sqlx::PgPool;
use std::time::Duration;
use tracing::{error, info, warn};

use crate::db;
use crate::models::OrderPlacedEvent;

const EXCHANGE: &str = "marketplace";
const QUEUE: &str = "pricing.order.placed";
const RKEY: &str = "order.placed";

/// Insert one price point per line item (the sold-at unit price).
pub async fn apply_event(pool: &PgPool, ev: &OrderPlacedEvent) -> anyhow::Result<()> {
    for item in &ev.items {
        db::insert_price_point(pool, item.product_id, item.store_id, item.unit_price).await?;
    }
    Ok(())
}

/// Consume order.placed forever, reconnecting with backoff. Honors process exit
/// via the tokio runtime shutting the task down.
pub async fn run(amqp_url: String, pool: PgPool) {
    let mut backoff = 2u64;
    loop {
        match try_consume(&amqp_url, &pool).await {
            Ok(()) => info!("consumer stream ended; reconnecting"),
            Err(e) => warn!("consumer error: {e:#}; retry in {backoff}s"),
        }
        tokio::time::sleep(Duration::from_secs(backoff)).await;
        backoff = (backoff * 2).min(30);
    }
}

async fn try_consume(amqp_url: &str, pool: &PgPool) -> anyhow::Result<()> {
    let conn = Connection::connect(amqp_url, ConnectionProperties::default()).await?;
    let channel = conn.create_channel().await?;
    channel.exchange_declare(EXCHANGE, ExchangeKind::Topic,
        ExchangeDeclareOptions { durable: true, ..Default::default() }, FieldTable::default()).await?;
    channel.queue_declare(QUEUE,
        QueueDeclareOptions { durable: true, ..Default::default() }, FieldTable::default()).await?;
    channel.queue_bind(QUEUE, EXCHANGE, RKEY, QueueBindOptions::default(), FieldTable::default()).await?;
    let mut consumer = channel.basic_consume(QUEUE, "pricing-api",
        BasicConsumeOptions::default(), FieldTable::default()).await?;
    info!("pricing consumer ready on {QUEUE}");

    while let Some(delivery) = consumer.next().await {
        let delivery = delivery?;
        match serde_json::from_slice::<OrderPlacedEvent>(&delivery.data) {
            Ok(ev) => match apply_event(pool, &ev).await {
                Ok(()) => { delivery.ack(BasicAckOptions::default()).await?; }
                Err(e) => { error!("apply failed: {e:#}; nack"); delivery.nack(BasicNackOptions::default()).await?; }
            },
            Err(e) => { warn!("malformed message discarded: {e:#}"); delivery.ack(BasicAckOptions::default()).await?; }
        }
    }
    Ok(())
}
```

- [ ] **Step 5: Export `consumer`** in `lib.rs`:
```rust
pub mod consumer;
```
Also ensure `pub mod models;` exposes `OrderItem`/`OrderPlacedEvent` (already public). The test imports `pricing_api::models::{OrderItem, OrderPlacedEvent}` and `pricing_api::consumer::apply_event`.

- [ ] **Step 6: Run → PASS** — `cargo test -- --test-threads=1` (the consumer test needs only the DB; it calls `apply_event` directly, no broker). Capture. `cargo build` clean (pulls lapin).

- [ ] **Step 7: Commit**
```bash
git add pricing-api/src pricing-api/tests pricing-api/Cargo.lock
git commit -m "feat(pricing-api): order.placed consumer recording price points"
```

---

### Task 8: Wire main.rs (pool + migrate + consumer task + serve + shutdown)

**Files:** Modify `pricing-api/src/main.rs`

- [ ] **Step 1: Replace `pricing-api/src/main.rs`**
```rust
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

use pricing_api::{build_router, consumer, db, AppState};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();
    dotenvy::dotenv().ok();

    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let amqp_url = std::env::var("RABBITMQ_URL")
        .unwrap_or_else(|_| "amqp://guest:guest@rabbitmq:5672".into());
    let port = std::env::var("PORT").unwrap_or_else(|_| "4002".into());

    let pool = db::create_pool(&database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    tracing::info!("migrations applied");

    // Background consumer task.
    let consumer_pool = pool.clone();
    tokio::spawn(async move { consumer::run(amqp_url, consumer_pool).await });

    let app = build_router(AppState { pool });
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("pricing-api listening on :{port}");
    axum::serve(listener, app).with_graceful_shutdown(shutdown_signal()).await?;
    Ok(())
}

async fn shutdown_signal() {
    use tokio::signal;
    let ctrl_c = async { signal::ctrl_c().await.ok(); };
    #[cfg(unix)]
    let term = async {
        signal::unix::signal(signal::unix::SignalKind::terminate()).expect("SIGTERM").recv().await;
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
}
```

> `build_router_health_only` is now unused by main but may remain in lib for the Task 2 test (the Task 2 health test was replaced by the DB-backed one in T4; you may delete `build_router_health_only` and update/remove the original Task-2 `tests/price_api.rs` health test if it referenced it — but T4 already replaced price_api.rs with a version using `build_router`. If `build_router_health_only` is now unused, delete it from lib.rs to avoid a dead-code warning.)

- [ ] **Step 2: Build + test** — `cd pricing-api && cargo build && cargo test -- --test-threads=1` → builds clean (no dead-code warnings; remove `build_router_health_only` if unused), all tests PASS. Capture.

- [ ] **Step 3: Commit**
```bash
git add pricing-api/src
git commit -m "feat(pricing-api): wire server, consumer task, graceful shutdown"
```

---

### Task 9: Dockerfile + compose service entry

**Files:** Create `pricing-api/Dockerfile`, `pricing-api/.dockerignore`; modify `docker-compose.yml`

- [ ] **Step 1: `pricing-api/.dockerignore`**
```
target
.git
```

- [ ] **Step 2: `pricing-api/Dockerfile`** (simple two-stage; migrations embedded via `sqlx::migrate!` at compile time, so no runtime copy needed):
```dockerfile
FROM rust:1.87-slim AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/pricing-api ./pricing-api
EXPOSE 4002
ENV RUST_LOG=info
ENTRYPOINT ["./pricing-api"]
```

> `sqlx::migrate!("./migrations")` embeds the SQL at compile time, so the builder needs `migrations/` (copied) but the runtime image does not. sqlx uses **runtime** queries (no `query!` macro), so the build needs NO database. No openssl: we did not enable a TLS feature; the binary links glibc only, matching `debian:bookworm-slim`.

- [ ] **Step 3: Add `pricing-api` service** to `docker-compose.yml` (after `timescale-pricing`, before `volumes:`):
```yaml
  pricing-api:
    build: ./pricing-api
    environment:
      DATABASE_URL: postgres://pricing:pricing@timescale-pricing:5432/pricing
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
      PORT: "4002"
      RUST_LOG: info
    ports:
      - "4002:4002"
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost:4002/health || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 10
    depends_on:
      timescale-pricing:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
```

- [ ] **Step 4: Build + run + verify** (controller runs in background per local docker constraints):
`docker compose up -d --build --wait pricing-api` → healthy.
Verify (from inside the container to avoid the host curl hook): `docker exec mono-repo-pricing-api-1 curl -sf http://localhost:4002/health` → `{"status":"ok","service":"pricing-api"}`.

- [ ] **Step 5: Commit**
```bash
git add pricing-api/Dockerfile pricing-api/.dockerignore docker-compose.yml
git commit -m "feat(pricing-api): dockerfile and compose service"
```

---

### Task 10: marketplace-api — upsertPrice client + POST /products wiring

**Files:** Modify `marketplace-api/src/clients/pricing.ts`, `marketplace-api/src/products/routes.ts`, `marketplace-api/tests/products.test.ts`

- [ ] **Step 1: Replace `marketplace-api/src/clients/pricing.ts`**
```ts
import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getPrice(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.pricingUrl}/price/${productId}`, 'price');
}

/**
 * Best-effort: push a price to pricing-api. Never throws — a failure (service
 * down, timeout) is swallowed so product creation/seeding is not coupled to
 * pricing-api availability. Returns true on a 2xx.
 */
export async function upsertPrice(
  productId: string,
  storeId: string,
  price: number,
): Promise<boolean> {
  try {
    const res = await fetch(`${config.pricingUrl}/price/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId, price }),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
```

- [ ] **Step 2: Add the failing test** to `marketplace-api/tests/products.test.ts`. The file already mocks `../src/clients/inventory.js`. Add a mock for pricing too. Near the existing inventory mock add:
```ts
vi.mock('../src/clients/pricing.js', () => ({
  getPrice: vi.fn(),
  upsertPrice: vi.fn().mockResolvedValue(true),
}));
import { upsertPrice } from '../src/clients/pricing.js';
```
Inside `describe('POST /products', ...)` add:
```ts
  it('provisions an initial price in pricing-api on create (best-effort)', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Carafe' });
    expect(res.status).toBe(201);
    expect(vi.mocked(upsertPrice)).toHaveBeenCalledWith(res.body.id, store.id, expect.any(Number));
  });
```

- [ ] **Step 3: Run → FAIL** — `cd marketplace-api && npx vitest run tests/products.test.ts` (upsertPrice not called). Capture.

- [ ] **Step 4: Wire `marketplace-api/src/products/routes.ts`** — add import:
```ts
import { upsertPrice } from '../clients/pricing.js';
```
Add a default near the existing `DEFAULT_INITIAL_STOCK`:
```ts
const DEFAULT_INITIAL_PRICE = 9.99;
```
In `POST /`, right after the existing `await upsertStock(...)` line, add:
```ts
  await upsertPrice(product.id, product.storeId, DEFAULT_INITIAL_PRICE);
```

- [ ] **Step 5: Run → PASS + full suite** — `npx vitest run tests/products.test.ts` PASS; `npm test` ALL pass (was 54; expect 55). Capture exact total.

- [ ] **Step 6: Commit**
```bash
git add marketplace-api/src/clients/pricing.ts marketplace-api/src/products/routes.ts marketplace-api/tests/products.test.ts
git commit -m "feat(marketplace-api): provision price on product create"
```

---

### Task 11: marketplace-api — seed prices into pricing-api

**Files:** Modify `marketplace-api/src/seed.ts`

- [ ] **Step 1: Edit `marketplace-api/src/seed.ts`** — add import:
```ts
import { upsertPrice } from './clients/pricing.js';
```
The seed already has a `seededProducts = await prisma.product.findMany(...)` loop that calls `upsertStock` (from plan 2). Extend that SAME loop to also push a price. Replace the existing provisioning loop body so each product gets both stock and price:
```ts
  const STOCK_BY_NAME: Record<string, number> = {
    'Coffee Beans 1kg': 50, 'Ceramic Mug': 200, 'French Press': 30,
    'Cordless Drill': 15, 'Screwdriver Set': 80, 'Tape Measure': 120,
  };
  const PRICE_BY_NAME: Record<string, number> = {
    'Coffee Beans 1kg': 12.50, 'Ceramic Mug': 8.00, 'French Press': 24.99,
    'Cordless Drill': 89.00, 'Screwdriver Set': 19.99, 'Tape Measure': 6.50,
  };
  const seededProducts = await prisma.product.findMany({ select: { id: true, storeId: true, name: true } });
  let stockProvisioned = 0, priceProvisioned = 0;
  for (const p of seededProducts) {
    if (await upsertStock(p.id, p.storeId, STOCK_BY_NAME[p.name] ?? 100)) stockProvisioned++;
    if (await upsertPrice(p.id, p.storeId, PRICE_BY_NAME[p.name] ?? 9.99)) priceProvisioned++;
  }
  console.log(`Provisioned stock for ${stockProvisioned}/${seededProducts.length}, prices for ${priceProvisioned}/${seededProducts.length} in specialist services`);
```
(Remove the old stock-only loop + its log line — this replaces them. Keep the "Seeded: ..." summary lines.)

- [ ] **Step 2: Verify** — `make seed` → prints the new `Provisioned stock for 6/6, prices for 6/6` line. Then:
`docker exec mono-repo-timescale-pricing-1 psql -U pricing -d pricing -tAc "select count(*) from prices;"` → `6`.
Spot-check: `... -tAc "select amount from prices order by amount;"` → includes `6.50 … 89.00`.

- [ ] **Step 3: Commit**
```bash
git add marketplace-api/src/seed.ts
git commit -m "feat(marketplace-api): seed prices into pricing-api"
```

---

### Task 12: READMEs + root status

**Files:** Create `pricing-api/README.md`; modify `README.md`

- [ ] **Step 1: Create `pricing-api/README.md`**
```markdown
# pricing-api

Rust (axum + sqlx) price service on **TimescaleDB**. Owns current price per product + a price-history hypertable; records sold-at price points on `order.placed`.

**Port:** 4002 · **DB:** TimescaleDB (`timescale-pricing`, host 5435) · **Events:** RabbitMQ (consumes `order.placed`)

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/price/:productId` | Current price (`{productId, storeId, price}`) or 404 |
| PUT | `/price/:productId` | Upsert price (`{storeId, price}`) — called by the gateway |
| GET | `/price/:productId/history` | Sold-at price points (`[{ts, price}]`, newest first) |

## Events

Consumes `order.placed` (exchange `marketplace`, key `order.placed`) and appends one price point per line item (the sold-at `unitPrice`) to the `price_points` hypertable.

## Run

    make up                  # full stack (repo root); migrations run on startup

## Test

    make test-pricing        # cargo test against timescale-pricing (needs infra up)
```

- [ ] **Step 2: Update root `README.md`** — replace the `pricing-api` row:
```markdown
| `pricing-api` | Rust + axum | Prices + history + order.placed consumer | 4002 | ✅ plan 3 |
```

- [ ] **Step 3: Commit**
```bash
git add pricing-api/README.md README.md
git commit -m "docs: pricing-api readme and root status"
```

---

### Task 13: Final verification (full order flow)

**Files:** none

- [ ] **Step 1: Full clean run** (controller runs docker steps in background)
```bash
make down
make up                                   # all 8 services healthy
cd marketplace-api && npx prisma migrate dev && cd ..
make seed                                  # stock 6/6 + prices 6/6
make test                                  # marketplace (55)
make test-inventory                        # go suite
make test-pricing                          # rust suite
```
Expected: all healthy; all three suites pass; seed reports stock + prices 6/6.

- [ ] **Step 2: End-to-end order flow** (the milestone — use fetch/`docker exec`, not host curl; re-`make seed` first since tests wipe data, then flush the gateway cache `docker exec mono-repo-redis-marketplace-1 redis-cli flushall`)
1. Browse: `GET http://localhost:4000/products` → each product now has BOTH numeric `price` AND numeric `stock`.
2. Login `customer@marketplace.dev` / `customer12345`; capture a product id + its stock.
3. `POST http://localhost:4000/orders` `{ items: [{ productId, quantity: 2 }] }` with the bearer token → **expect 201** (price present → no 503; stock check passes; `order.placed` published). Body has a numeric `total`.
4. Verify cross-service effects:
   - Stock decremented: `GET http://localhost:4001/stock/{id}` → dropped by 2.
   - Price point recorded: `GET http://localhost:4002/price/{id}/history` → at least one point with the order's unit price (or `docker exec mono-repo-timescale-pricing-1 psql -U pricing -d pricing -tAc "select count(*) from price_points where product_id='{id}';"` ≥ 1).

- [ ] **Step 3: Tag completion**
```bash
git status   # clean
git commit --allow-empty -m "chore: plan 3 complete — pricing-api + full order flow"
```

---

## Spec coverage (plan 3 scope)

| Spec item | Task |
|---|---|
| pricing-api: Rust + axum, sqlx + sqlx migrate, TimescaleDB, port 4002 | 1–9 |
| Current price per product (rows carry store_id) | 3–5 |
| Price history (TimescaleDB hypertable) | 3, 6 |
| Consumes `order.placed` → records sold-at price point | 7 |
| REST: get price / get history / set price (gateway-called) | 4, 5, 6, 10 |
| Gateway-driven price provisioning (consistent with plan 2) | 10, 11 |
| Full order flow unblocked (price present → POST /orders 201) | 13 |
| Dockerfile per service + compose entry | 9 |
| Service README + root status | 12 |
| Deferred: redis-pricing caching (YAGNI for a PK lookup); computed/dynamic pricing | — |

## Decisions

- **Composite PK `(product_id, store_id)`** on `prices` (matches the multi-tenant row model; gateway looks up by product_id, a product has one store → single row).
- **Money as `rust_decimal::Decimal` + `serde-float`** so the JSON `price` is a number (gateway requires `typeof === 'number'`). NUMERIC(12,2) ↔ Decimal is exact.
- **sqlx runtime queries (no `query!` macro)** → Docker build needs no database; no `.sqlx` cache to maintain.
- **order.placed records history only** (sold-at points in the hypertable); current price is set only by gateway upsert. Matches the spec ("records sold-at price point").
- **lib + bin split** so integration tests in `tests/` can import `build_router`/`AppState`/modules.
- **Tests isolate via random UUIDs** against the shared `pricing` DB (no truncation — avoids TimescaleDB hypertable truncate quirks); migrations applied idempotently in the test pool helper.
- **redis-pricing deferred** (YAGNI). **timescale-pricing host port 5435.**
- **Gateway-driven upsert** (consistent with plan 2): marketplace-api best-effort-PUTs price on product create + seed; pricing-api stays a pure price store.
