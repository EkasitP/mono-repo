CREATE TABLE IF NOT EXISTS prices (
    product_id  UUID          NOT NULL,
    store_id    UUID          NOT NULL,
    amount      NUMERIC(12,2) NOT NULL,
    updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, store_id)
);
