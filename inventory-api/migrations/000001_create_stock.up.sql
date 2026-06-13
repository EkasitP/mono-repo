CREATE TABLE stock (
    product_id  UUID        PRIMARY KEY,
    store_id    UUID        NOT NULL,
    quantity    INTEGER     NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stock_store_id_idx ON stock (store_id);
