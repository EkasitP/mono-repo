use futures_lite::StreamExt;
use lapin::{message::Delivery, options::*, types::FieldTable, Connection, ConnectionProperties, ExchangeKind};
use sqlx::PgPool;
use std::time::Duration;
use tracing::{error, info, warn};

use crate::db;
use crate::models::OrderPlacedEvent;

const EXCHANGE: &str = "marketplace";
const QUEUE_PLACED: &str = "pricing.order.placed";
const QUEUE_CANCELLED: &str = "pricing.order.cancelled";
const RKEY_PLACED: &str = "order.placed";
const RKEY_CANCELLED: &str = "order.cancelled";

/// Insert one price point per line item (the sold-at unit price).
pub async fn apply_event(pool: &PgPool, ev: &OrderPlacedEvent) -> anyhow::Result<()> {
    for item in &ev.items {
        db::insert_price_point(pool, item.product_id, item.store_id, item.unit_price).await?;
    }
    Ok(())
}

/// Insert one reversal price point per line item — the negated sold-at price.
/// Append-only: the original point stays, preserving the price-history audit trail.
pub async fn apply_cancellation(pool: &PgPool, ev: &OrderPlacedEvent) -> anyhow::Result<()> {
    for item in &ev.items {
        db::insert_price_point(pool, item.product_id, item.store_id, -item.unit_price).await?;
    }
    Ok(())
}

#[derive(Clone, Copy)]
enum EventKind {
    Placed,
    Cancelled,
}

/// Consume order.placed + order.cancelled forever, reconnecting with backoff.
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

    for (queue, rkey) in [(QUEUE_PLACED, RKEY_PLACED), (QUEUE_CANCELLED, RKEY_CANCELLED)] {
        channel.queue_declare(queue.into(),
            QueueDeclareOptions { durable: true, ..Default::default() }, FieldTable::default()).await?;
        channel.queue_bind(queue.into(), EXCHANGE.into(), rkey.into(),
            QueueBindOptions::default(), FieldTable::default()).await?;
    }

    let mut placed = channel.basic_consume(QUEUE_PLACED.into(), "pricing-placed".into(),
        BasicConsumeOptions::default(), FieldTable::default()).await?;
    let mut cancelled = channel.basic_consume(QUEUE_CANCELLED.into(), "pricing-cancelled".into(),
        BasicConsumeOptions::default(), FieldTable::default()).await?;
    info!("pricing consumer ready on {QUEUE_PLACED} + {QUEUE_CANCELLED}");

    loop {
        tokio::select! {
            d = placed.next() => match d {
                Some(delivery) => handle(pool, delivery?, EventKind::Placed).await?,
                None => break,
            },
            d = cancelled.next() => match d {
                Some(delivery) => handle(pool, delivery?, EventKind::Cancelled).await?,
                None => break,
            },
        }
    }
    Ok(())
}

/// Decode one delivery and apply the matching handler, ack/nack-ing the same way
/// for both event kinds (ack malformed; nack on handler error).
async fn handle(pool: &PgPool, delivery: Delivery, kind: EventKind) -> anyhow::Result<()> {
    match serde_json::from_slice::<OrderPlacedEvent>(&delivery.data) {
        Ok(ev) => {
            let res = match kind {
                EventKind::Placed => apply_event(pool, &ev).await,
                EventKind::Cancelled => apply_cancellation(pool, &ev).await,
            };
            match res {
                Ok(()) => { delivery.ack(BasicAckOptions::default()).await?; }
                Err(e) => { error!("apply failed: {e:#}; nack"); delivery.nack(BasicNackOptions::default()).await?; }
            }
        }
        Err(e) => { warn!("malformed message discarded: {e:#}"); delivery.ack(BasicAckOptions::default()).await?; }
    }
    Ok(())
}
