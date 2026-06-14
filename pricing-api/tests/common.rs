use sqlx::{postgres::PgPoolOptions, PgPool};

pub async fn test_pool() -> PgPool {
    let url = std::env::var("TEST_DATABASE_URL")
        .unwrap_or_else(|_| "postgres://pricing:pricing@localhost:5435/pricing".into());
    let pool = PgPoolOptions::new().max_connections(4).connect(&url).await
        .expect("test DB connect");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrate");
    pool
}
