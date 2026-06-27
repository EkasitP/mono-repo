mod common;

use pricing_api::consumer::{apply_cancellation, apply_event};
use pricing_api::models::{OrderItem, OrderPlacedEvent};
use rust_decimal::Decimal;
use uuid::Uuid;

#[tokio::test]
async fn apply_event_records_a_point_per_item() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    let ev = OrderPlacedEvent {
        order_id: "o1".into(),
        user_id: "u1".into(),
        items: vec![OrderItem {
            product_id: pid, store_id: sid, quantity: 2,
            unit_price: rust_decimal::Decimal::new(999, 2), // 9.99
        }],
    };
    apply_event(&pool, &ev).await.unwrap();

    let n: (i64,) = sqlx::query_as("SELECT count(*) FROM price_points WHERE product_id = $1")
        .bind(pid).fetch_one(&pool).await.unwrap();
    assert_eq!(n.0, 1);
}

#[tokio::test]
async fn apply_cancellation_records_a_negative_point_per_item() {
    let pool = common::test_pool().await;
    let pid = Uuid::new_v4();
    let sid = Uuid::new_v4();
    let ev = OrderPlacedEvent {
        order_id: "o1".into(),
        user_id: "u1".into(),
        items: vec![OrderItem {
            product_id: pid, store_id: sid, quantity: 2,
            unit_price: Decimal::new(999, 2), // 9.99
        }],
    };
    apply_cancellation(&pool, &ev).await.unwrap();

    let amount: (Decimal,) = sqlx::query_as("SELECT amount FROM price_points WHERE product_id = $1")
        .bind(pid).fetch_one(&pool).await.unwrap();
    assert_eq!(amount.0, Decimal::new(-999, 2)); // -9.99, an append-only reversal
}
