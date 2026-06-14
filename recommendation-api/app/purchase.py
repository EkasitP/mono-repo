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
