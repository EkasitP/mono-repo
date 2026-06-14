import json
import logging

import aio_pika
from aio_pika import ExchangeType

from app.config import settings
from app.purchase import record_purchase

logger = logging.getLogger(__name__)
EXCHANGE, QUEUE, RKEY = "marketplace", "recommendation.order.placed", "order.placed"


async def handle_order(payload: dict) -> None:
    user_id = payload["userId"]
    for item in payload["items"]:
        await record_purchase(user_id, item["productId"], item["storeId"], item["quantity"])
    logger.info("recorded order %s for user %s (%d items)", payload.get("orderId"), user_id, len(payload["items"]))


async def start_consumer() -> None:
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=10)
        exchange = await channel.declare_exchange(EXCHANGE, ExchangeType.TOPIC, durable=True)
        queue = await channel.declare_queue(QUEUE, durable=True)
        await queue.bind(exchange, routing_key=RKEY)
        logger.info("recommendation consumer ready on %s", QUEUE)
        async with queue.iterator() as it:
            async for message in it:
                async with message.process():
                    try:
                        await handle_order(json.loads(message.body))
                    except (KeyError, json.JSONDecodeError):
                        logger.exception("malformed order.placed discarded")
                    except Exception:
                        logger.exception("unexpected error processing order.placed — message discarded")
