#[tokio::test]
async fn migrations_apply() {
    let url = std::env::var("TEST_DATABASE_URL")
        .unwrap_or_else(|_| "postgres://pricing:pricing@localhost:5435/pricing".into());
    let pool = pricing_api::db::create_pool(&url).await.unwrap();
    sqlx::migrate!("./migrations").run(&pool).await.unwrap();
    let row: (i64,) = sqlx::query_as("SELECT count(*) FROM prices")
        .fetch_one(&pool).await.unwrap();
    assert_eq!(row.0, 0);
}
