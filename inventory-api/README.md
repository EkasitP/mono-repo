# inventory-api

Go (net/http + pgx + sqlc) stock service. Owns stock levels per product; decrements on `order.placed`.

**Port:** 4001 · **DB:** PostgreSQL (`postgres-inventory`, host 5434) · **Events:** RabbitMQ (consumes `order.placed`)

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/stock/:productId` | Stock for a product (`{productId, storeId, stock}`) or 404 |
| PUT | `/stock/:productId` | Upsert stock (`{storeId, quantity}`) — called by the gateway |

## Events

Consumes `order.placed` (exchange `marketplace`, key `order.placed`) and decrements `quantity` per line item (clamped at 0).

## Run

    make up                  # full stack (repo root)
    # migrations run automatically on container start

## Test

    make test-inventory      # go test against postgres-inventory (needs infra up)
