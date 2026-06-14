pub mod consumer;
pub mod db;
pub mod errors;
pub mod handlers;
pub mod models;

use axum::{routing::get, Router};
use sqlx::PgPool;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
}

pub fn build_router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(handlers::health))
        .route("/price/{product_id}", get(handlers::get_price).put(handlers::upsert_price))
        .route("/price/{product_id}/history", get(handlers::get_price_history))
        .with_state(state)
}

/// DB-free router with only /health (Task 2 health test).
pub fn build_router_health_only() -> Router {
    Router::new().route("/health", get(handlers::health))
}
