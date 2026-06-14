use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;
use uuid::Uuid;

use crate::models::Price;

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
