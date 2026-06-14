use axum::{extract::{Path, State}, response::Json};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::{db, errors::AppError, AppState};

pub async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "service": "pricing-api" }))
}

pub async fn get_price(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    match db::get_price(&state.pool, product_id).await? {
        Some(p) => Ok(Json(json!({
            "productId": p.product_id,
            "storeId": p.store_id,
            "price": p.amount,
        }))),
        None => Err(AppError::NotFound),
    }
}

pub async fn get_price_history(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let points = db::get_price_history(&state.pool, product_id).await?;
    let body: Vec<Value> = points.iter()
        .map(|p| json!({ "ts": p.ts, "price": p.amount }))
        .collect();
    Ok(Json(json!(body)))
}

pub async fn upsert_price(
    State(state): State<AppState>,
    Path(product_id): Path<Uuid>,
    axum::Json(input): axum::Json<crate::models::PriceInput>,
) -> Result<Json<Value>, AppError> {
    let p = db::upsert_price(&state.pool, product_id, input).await?;
    Ok(Json(json!({
        "productId": p.product_id,
        "storeId": p.store_id,
        "price": p.amount,
    })))
}
