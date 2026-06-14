from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.config import settings
from app.models import Purchase


async def init_db() -> AsyncMongoClient:
    client = AsyncMongoClient(settings.mongo_url)
    await init_beanie(database=client[settings.mongo_db], document_models=[Purchase])
    return client
