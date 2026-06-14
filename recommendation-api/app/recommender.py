from app.config import settings
from app.models import Purchase

_GROUP = {
    "$group": {
        "_id": {"product_id": "$product_id", "store_id": "$store_id"},
        "score": {"$sum": "$quantity"},
    }
}
_PROJECT = {
    "$project": {"_id": 0, "productId": "$_id.product_id", "storeId": "$_id.store_id", "score": "$score"}
}


async def get_recommendations(user_id: str) -> list[dict]:
    collection = Purchase.get_pymongo_collection()
    owned = {p.product_id for p in await Purchase.find(Purchase.user_id == user_id).to_list()}

    pipeline = [_GROUP, {"$match": {"_id.product_id": {"$nin": list(owned)}}},
                {"$sort": {"score": -1}}, {"$limit": settings.top_n}, _PROJECT]
    # NOTE: In pymongo 4.x async driver, aggregate() is a coroutine that must be
    # awaited to obtain the AsyncCommandCursor; then to_list() is called on the cursor.
    cursor = await collection.aggregate(pipeline)
    results = await cursor.to_list()

    if not results and owned:
        fallback = [_GROUP, {"$sort": {"score": -1}}, {"$limit": settings.top_n}, _PROJECT]
        cursor2 = await collection.aggregate(fallback)
        results = await cursor2.to_list()
    return results
