# Plan — Order Cancellation across 4 repos

Status: **reviewed, ready to implement** · Author: RPI session · Feature: customer cancels a `PLACED` order; the reversal fans out to all specialist services.

## Approach

A clean mirror of the existing `order.placed` flow: a new **`order.cancelled`** event on the
same `marketplace` topic exchange, with each consumer **reversing** what it did on placement.

### Event contract (new)

Routing key `order.cancelled` on exchange `marketplace`. **Payload shape is identical to
`order.placed`**, so every consumer reuses its existing deserialization struct verbatim:

```json
{
  "orderId": "uuid",
  "userId":  "uuid",
  "items": [{ "productId": "uuid", "storeId": "uuid", "quantity": 1, "unitPrice": 9.99 }]
}
```

## Resolved design decisions

1. **Pricing reversal** — append a price point with **negated amount** (append-only audit
   trail). Deleting points would break the audit history, so it is explicitly rejected.
2. **Recommendation underflow** — `revert_purchase` decrements the counter, **floored at 0**;
   the purchase document is kept (not deleted).
3. **Dedupe / idempotency** — **no guard.** RabbitMQ is at-least-once; the existing
   `order.placed` consumers are non-idempotent by design (publisher JSDoc: "accepted for v1;
   v2 should add an outbox/retry"). Cancellation matches that v1 contract. Redelivery of a
   single publish can double-apply (over-restock, over-decrement) — **known risk, deferred to
   v2** (inbox/processed-events pattern across *all* events, plus a `UNIQUE(order_id,
   product_id, kind)` index on pricing's append-only points).
4. **Order status** — stays a **plain `String`** (matches the codebase; `status` is not an
   enum). `PLACED → CANCELLED` is the first-ever transition; `CANCELLED` is the second-ever
   state. No migration needed. The literal is centralized in a `const`.

## Per-service changes

### 1. `marketplace-api` (Node · Express · Prisma) — emit the event

- **`src/events/publisher.ts`**
  - Add `OrderCancelledEvent` type (alias of `OrderPlacedEvent`).
  - Add `publishOrderCancelled(event)` — copy of `publishOrderPlaced`, routing key
    `'order.cancelled'`, `{ persistent: true }`, awaits publisher confirm.
- **`src/orders/routes.ts`**
  - Add `POST /:id/cancel` — `requireAuth`, `requireRole('CUSTOMER')`:
    1. Fetch order by `id` **with items**. `404` if not found.
    2. `403` if `order.userId !== req.user.sub`.
    3. `409` if `order.status !== 'PLACED'` (covers double-cancel; no re-publish).
    4. `prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } })`.
    5. `publishOrderCancelled` with items mapped to
       `{ productId, storeId, quantity, unitPrice }`.
    6. Return `200` with the updated order.
  - Centralize `'PLACED'` / `'CANCELLED'` in a shared `const` (e.g. `OrderStatus`).
- **Tests**
  - `tests/orders.test.ts`: cancel happy path (200 + status flips), 403 other user,
    409 double-cancel, 404 unknown order.
  - `tests/publisher.test.ts`: `publishOrderCancelled` publishes to key `order.cancelled`.

### 2. `inventory-api` (Go · sqlc) — restock

- **`internal/db/query.sql`**
  - Add `-- name: IncrementStock :one`
    `UPDATE stock SET quantity = quantity + $2, updated_at = NOW() WHERE product_id = $1
    RETURNING product_id, store_id, quantity, updated_at;`
  - Regenerate sqlc → `query.sql.go`, `querier.go`.
- **`internal/consumer/consumer.go`**
  - Bind a **second queue** `inventory.order.cancelled` to routing key `order.cancelled`.
  - Add `RevertOrder(ctx, ev)` calling `IncrementStock`, with the same skip-unknown-product
    handling as `ApplyOrder` (warn + continue on invalid/absent product).
- **Tests** — `internal/consumer/consumer_test.go`: revert increments stock; unknown product
  skipped.

### 3. `pricing-api` (Rust · axum · sqlx) — append reversal point

- **`src/consumer.rs`**
  - Bind a **second queue** `pricing.order.cancelled` to routing key `order.cancelled`.
  - Add `apply_cancellation(pool, ev)` → for each item, `insert_price_point(pool,
    product_id, store_id, -unit_price)`.
  - Reuse the existing `OrderPlacedEvent` struct (identical payload).
- **Tests** — `tests/consumer.rs`: cancellation inserts a negative-amount price point.

### 4. `recommendation-api` (Python · FastAPI · MongoDB) — undo purchase

- **`app/purchase.py`**
  - Add `revert_purchase(user_id, product_id, store_id, quantity)`:
    `$inc quantity by -quantity`, then floor at 0 (e.g. `$max`/guarded update); keep the doc.
- **`app/consumer.py`**
  - Bind a **second queue** `recommendation.order.cancelled` to routing key
    `order.cancelled`; route it to `revert_purchase`.
- **Tests** — `tests/test_consumer.py`: cancellation decrements the purchase counter, floored
  at 0.

## Verification

- `make test` for each affected service (gateway, inventory, pricing, recommendation).
- Each consumer test proves the reversal undoes placement.
- Gateway test proves the `PLACED → CANCELLED` transition and the publish.
- Done = green test output shown (not a summary); contracts identical across all 4 repos.

## Out of scope (v2)

- Idempotent consumers (inbox/processed-events; pricing unique-constraint dedupe).
- Outbox/retry for the publisher (shared with the existing `order.placed` v1 gap).
- Formal `OrderStatus` enum / Prisma enum + migration.
- Storefront (`marketplace-web`) cancel UI.
- Partial cancellation / per-line-item cancel; cancel time-window or admin override.
