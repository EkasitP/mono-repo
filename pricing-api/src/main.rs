use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

use pricing_api::{build_router, consumer, db, AppState};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();
    dotenvy::dotenv().ok();

    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let amqp_url = std::env::var("RABBITMQ_URL")
        .unwrap_or_else(|_| "amqp://guest:guest@rabbitmq:5672".into());
    let port = std::env::var("PORT").unwrap_or_else(|_| "4002".into());

    let pool = db::create_pool(&database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    tracing::info!("migrations applied");

    let consumer_pool = pool.clone();
    tokio::spawn(async move { consumer::run(amqp_url, consumer_pool).await });

    let app = build_router(AppState { pool });
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("pricing-api listening on :{port}");
    axum::serve(listener, app).with_graceful_shutdown(shutdown_signal()).await?;
    Ok(())
}

async fn shutdown_signal() {
    use tokio::signal;
    let ctrl_c = async { signal::ctrl_c().await.ok(); };
    #[cfg(unix)]
    let term = async {
        signal::unix::signal(signal::unix::SignalKind::terminate()).expect("SIGTERM").recv().await;
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
}
