mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use serde_json::Value;
use tower::ServiceExt;
use uuid::Uuid;

use pricing_api::{build_router, AppState};

#[tokio::test]
async fn put_price_upserts() {
    let pool = common::test_pool().await;
    let app = build_router(AppState { pool });
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();

    let put = |app: axum::Router, body: String| async move {
        app.oneshot(Request::builder().method("PUT")
            .uri(format!("/price/{pid}"))
            .header("content-type", "application/json")
            .body(Body::from(body)).unwrap()).await.unwrap()
    };

    let resp = put(app.clone(), format!(r#"{{"store_id":"{sid}","price":5.50}}"#)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["price"].as_f64().unwrap(), 5.50);

    let resp = put(app.clone(), format!(r#"{{"store_id":"{sid}","price":7.25}}"#)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["price"].as_f64().unwrap(), 7.25);
}

#[tokio::test]
async fn health_ok() {
    let pool = common::test_pool().await;
    let app = build_router(AppState { pool });
    let resp = app.oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
}

#[tokio::test]
async fn get_price_found_and_missing() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    sqlx::query("INSERT INTO prices(product_id, store_id, amount) VALUES ($1,$2,$3)")
        .bind(pid).bind(sid).bind(rust_decimal::Decimal::new(1299, 2))
        .execute(&pool).await.unwrap();

    let app = build_router(AppState { pool });

    let resp = app.clone()
        .oneshot(Request::builder().uri(format!("/price/{pid}")).body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert!(json["price"].is_number(), "price must be a JSON number");
    assert_eq!(json["price"].as_f64().unwrap(), 12.99);

    let resp = app.clone()
        .oneshot(Request::builder().uri(format!("/price/{}", Uuid::new_v4())).body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);

    let resp = app
        .oneshot(Request::builder().uri("/price/not-a-uuid").body(Body::empty()).unwrap())
        .await.unwrap();
    assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
}
