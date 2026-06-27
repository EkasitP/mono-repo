-- name: GetStock :one
SELECT product_id, store_id, quantity, updated_at
FROM stock
WHERE product_id = $1;

-- name: UpsertStock :one
INSERT INTO stock (product_id, store_id, quantity, updated_at)
VALUES ($1, $2, $3, NOW())
ON CONFLICT (product_id)
DO UPDATE SET
    store_id   = EXCLUDED.store_id,
    quantity   = EXCLUDED.quantity,
    updated_at = NOW()
RETURNING product_id, store_id, quantity, updated_at;

-- name: DecrementStock :one
UPDATE stock
SET
    quantity   = GREATEST(0, quantity - $2),
    updated_at = NOW()
WHERE product_id = $1
RETURNING product_id, store_id, quantity, updated_at;

-- name: IncrementStock :one
UPDATE stock
SET
    quantity   = quantity + $2,
    updated_at = NOW()
WHERE product_id = $1
RETURNING product_id, store_id, quantity, updated_at;
