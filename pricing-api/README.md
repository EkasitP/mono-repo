# pricing-api

Rust (axum + sqlx) price service on **TimescaleDB**. Owns current price per product + a price-history hypertable; records sold-at price points on `order.placed`.

**Port:** 4002 · **DB:** TimescaleDB (`timescale-pricing`, host 5435) · **Events:** RabbitMQ (consumes `order.placed`)

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/price/:productId` | Current price (`{productId, storeId, price}`) or 404 |
| PUT | `/price/:productId` | Upsert price (`{store_id, price}`) — called by the gateway |
| GET | `/price/:productId/history` | Sold-at price points (`[{ts, price}]`, newest first) |

## Events

Consumes `order.placed` (exchange `marketplace`, key `order.placed`) and appends one price point per line item (the sold-at `unitPrice`) to the `price_points` hypertable.

## Run

    make up                  # full stack (repo root); migrations run on startup

## Test

    make test-pricing        # cargo test against timescale-pricing (needs infra up)
