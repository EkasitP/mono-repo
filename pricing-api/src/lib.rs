pub mod db;
pub mod handlers;

use axum::{routing::get, Router};

/// DB-free router with only /health (used by the Task 2 health test).
pub fn build_router_health_only() -> Router {
    Router::new().route("/health", get(handlers::health))
}
