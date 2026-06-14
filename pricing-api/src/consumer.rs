use futures_lite::StreamExt;
use lapin::{options::*, types::FieldTable, Connection, ConnectionProperties, ExchangeKind};
use sqlx::PgPool;
use std::time::Duration;
use tracing::{error, info, warn};

use crate::db;
use crate::models::OrderPlacedEvent;

const EXCHANGE: &str = "marketplace";
const QUEUE: &str = "pricing.order.placed";
const RKEY: &str = "order.placed";

/// Insert one price point per line item (the sold-at unit price).
pub async fn apply_event(pool: &PgPool, ev: &OrderPlacedEvent) -> anyhow::Result<()> {
    for item in &ev.items {
        db::insert_price_point(pool, item.product_id, item.store_id, item.unit_price).await?;
    }
    Ok(())
}

/// Consume order.placed forever, reconnecting with backoff.
pub async fn run(amqp_url: String, pool: PgPool) {
    let mut backoff = 2u64;
    loop {
        match try_consume(&amqp_url, &pool).await {
            Ok(()) => info!("consumer stream ended; reconnecting"),
            Err(e) => warn!("consumer error: {e:#}; retry in {backoff}s"),
        }
        tokio::time::sleep(Duration::from_secs(backoff)).await;
        backoff = (backoff * 2).min(30);
    }
}

async fn try_consume(amqp_url: &str, pool: &PgPool) -> anyhow::Result<()> {
    let conn = Connection::connect(amqp_url, ConnectionProperties::default()).await?;
    let channel = conn.create_channel().await?;
    channel.exchange_declare(EXCHANGE.into(), ExchangeKind::Topic,
        ExchangeDeclareOptions { durable: true, ..Default::default() }, FieldTable::default()).await?;
    channel.queue_declare(QUEUE.into(),
        QueueDeclareOptions { durable: true, ..Default::default() }, FieldTable::default()).await?;
    channel.queue_bind(QUEUE.into(), EXCHANGE.into(), RKEY.into(), QueueBindOptions::default(), FieldTable::default()).await?;
    let mut consumer = channel.basic_consume(QUEUE.into(), "pricing-api".into(),
        BasicConsumeOptions::default(), FieldTable::default()).await?;
    info!("pricing consumer ready on {QUEUE}");

    while let Some(delivery) = consumer.next().await {
        let delivery = delivery?;
        match serde_json::from_slice::<OrderPlacedEvent>(&delivery.data) {
            Ok(ev) => match apply_event(pool, &ev).await {
                Ok(()) => { delivery.ack(BasicAckOptions::default()).await?; }
                Err(e) => { error!("apply failed: {e:#}; nack"); delivery.nack(BasicNackOptions::default()).await?; }
            },
            Err(e) => { warn!("malformed message discarded: {e:#}"); delivery.ack(BasicAckOptions::default()).await?; }
        }
    }
    Ok(())
}
