use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt().with_env_filter(
        tracing_subscriber::EnvFilter::try_from_default_env()
            .unwrap_or_else(|_| "info".into()),
    ).init();

    let port = std::env::var("PORT").unwrap_or_else(|_| "4002".into());
    let app = pricing_api::build_router_health_only();
    let listener = TcpListener::bind(format!("0.0.0.0:{port}")).await?;
    tracing::info!("pricing-api listening on :{port}");
    axum::serve(listener, app).await?;
    Ok(())
}
