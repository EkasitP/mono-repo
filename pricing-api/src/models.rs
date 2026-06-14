use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Price {
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub amount: Decimal,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct PriceInput {
    pub store_id: Uuid,
    pub price: Decimal,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct PricePoint {
    pub ts: DateTime<Utc>,
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub amount: Decimal,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderItem {
    pub product_id: Uuid,
    pub store_id: Uuid,
    pub quantity: i64,
    pub unit_price: Decimal,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderPlacedEvent {
    pub order_id: String,
    pub user_id: String,
    pub items: Vec<OrderItem>,
}
