CREATE TABLE IF NOT EXISTS price_points (
    ts          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    product_id  UUID          NOT NULL,
    store_id    UUID          NOT NULL,
    amount      NUMERIC(12,2) NOT NULL
);

SELECT create_hypertable('price_points', 'ts', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS price_points_product_time
    ON price_points (product_id, ts DESC);
