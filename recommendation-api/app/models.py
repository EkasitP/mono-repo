from datetime import datetime, timezone

import pymongo
from beanie import Document
from pymongo import IndexModel
from pydantic import Field


class Purchase(Document):
    user_id: str
    product_id: str
    store_id: str
    quantity: int = 0
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "purchases"
        indexes = [
            IndexModel(
                [("user_id", pymongo.ASCENDING), ("product_id", pymongo.ASCENDING)],
                name="user_product_unique",
                unique=True,
            ),
        ]
