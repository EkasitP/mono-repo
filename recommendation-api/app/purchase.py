from datetime import datetime, timezone

from app.models import Purchase


async def record_purchase(user_id: str, product_id: str, store_id: str, quantity: int) -> None:
    collection = Purchase.get_pymongo_collection()
    await collection.update_one(
        {"user_id": user_id, "product_id": product_id},
        {
            "$inc": {"quantity": quantity},
            "$set": {"store_id": store_id, "updated_at": datetime.now(timezone.utc)},
            "$setOnInsert": {"user_id": user_id, "product_id": product_id},
        },
        upsert=True,
    )


async def revert_purchase(user_id: str, product_id: str, store_id: str, quantity: int) -> None:
    """Undo a recorded purchase when its order is cancelled. Decrements the
    counter, floored at 0 (aggregation-pipeline update keeps the floor atomic),
    and never creates a doc — reverting an unrecorded purchase is a no-op."""
    collection = Purchase.get_pymongo_collection()
    await collection.update_one(
        {"user_id": user_id, "product_id": product_id},
        [
            {
                "$set": {
                    "quantity": {"$max": [0, {"$subtract": ["$quantity", quantity]}]},
                    "store_id": store_id,
                    "updated_at": datetime.now(timezone.utc),
                }
            }
        ],
        upsert=False,
    )
