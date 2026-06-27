import asyncio
import json
import logging

import aio_pika
from aio_pika import ExchangeType

from app.config import settings
from app.purchase import record_purchase, revert_purchase

logger = logging.getLogger(__name__)
EXCHANGE = "marketplace"
QUEUE_PLACED, RKEY_PLACED = "recommendation.order.placed", "order.placed"
QUEUE_CANCELLED, RKEY_CANCELLED = "recommendation.order.cancelled", "order.cancelled"


async def handle_order(payload: dict) -> None:
    user_id = payload["userId"]
    for item in payload["items"]:
        await record_purchase(user_id, item["productId"], item["storeId"], item["quantity"])
    logger.info("recorded order %s for user %s (%d items)", payload.get("orderId"), user_id, len(payload["items"]))


async def handle_cancellation(payload: dict) -> None:
    user_id = payload["userId"]
    for item in payload["items"]:
        await revert_purchase(user_id, item["productId"], item["storeId"], item["quantity"])
    logger.info("reverted order %s for user %s (%d items)", payload.get("orderId"), user_id, len(payload["items"]))


async def start_consumer() -> None:
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    channel = await connection.channel()
    await channel.set_qos(prefetch_count=10)
    exchange = await channel.declare_exchange(EXCHANGE, ExchangeType.TOPIC, durable=True)

    placed_q = await channel.declare_queue(QUEUE_PLACED, durable=True)
    await placed_q.bind(exchange, routing_key=RKEY_PLACED)
    cancelled_q = await channel.declare_queue(QUEUE_CANCELLED, durable=True)
    await cancelled_q.bind(exchange, routing_key=RKEY_CANCELLED)

    def make_handler(fn, label):
        async def on_message(message: aio_pika.abc.AbstractIncomingMessage) -> None:
            async with message.process():
                try:
                    await fn(json.loads(message.body))
                except (KeyError, json.JSONDecodeError):
                    logger.exception("malformed %s discarded", label)
                except Exception:
                    logger.exception("failed to handle %s", label)

        return on_message

    await placed_q.consume(make_handler(handle_order, RKEY_PLACED))
    await cancelled_q.consume(make_handler(handle_cancellation, RKEY_CANCELLED))
    logger.info("recommendation consumer ready on %s + %s", QUEUE_PLACED, QUEUE_CANCELLED)
    # Keep the coroutine (and thus the connection) alive until cancelled on shutdown.
    try:
        await asyncio.Future()
    finally:
        await connection.close()
