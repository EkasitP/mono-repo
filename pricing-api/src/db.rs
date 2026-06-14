use rust_decimal::Decimal;
use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;
use uuid::Uuid;

use crate::models::{Price, PriceInput, PricePoint};

pub async fn create_pool(database_url: &str) -> anyhow::Result<PgPool> {
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect(database_url)
        .await?;
    Ok(pool)
}

pub async fn get_price(pool: &PgPool, product_id: Uuid) -> sqlx::Result<Option<Price>> {
    sqlx::query_as::<_, Price>(
        "SELECT product_id, store_id, amount, updated_at FROM prices WHERE product_id = $1 LIMIT 1",
    )
    .bind(product_id)
    .fetch_optional(pool)
    .await
}

pub async fn get_price_history(pool: &PgPool, product_id: Uuid) -> sqlx::Result<Vec<PricePoint>> {
    sqlx::query_as::<_, PricePoint>(
        "SELECT ts, product_id, store_id, amount FROM price_points
         WHERE product_id = $1 ORDER BY ts DESC LIMIT 500",
    )
    .bind(product_id)
    .fetch_all(pool).await
}

pub async fn insert_price_point(pool: &PgPool, product_id: Uuid, store_id: Uuid, amount: Decimal) -> sqlx::Result<()> {
    sqlx::query("INSERT INTO price_points (ts, product_id, store_id, amount) VALUES (now(), $1, $2, $3)")
        .bind(product_id).bind(store_id).bind(amount)
        .execute(pool).await?;
    Ok(())
}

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
