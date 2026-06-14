import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI

from app.consumer import start_consumer
from app.db import init_db
from app.recommender import get_recommendations

logging.basicConfig(level=logging.INFO)

_mongo_client = None
_consumer_task: asyncio.Task | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _mongo_client, _consumer_task
    _mongo_client = await init_db()
    _consumer_task = asyncio.create_task(start_consumer())
    yield
    if _consumer_task and not _consumer_task.done():
        _consumer_task.cancel()
        try:
            await _consumer_task
        except asyncio.CancelledError:
            pass
    if _mongo_client is not None:
        await _mongo_client.aclose()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "recommendation-api"}


@app.get("/recommendations/{user_id}")
async def recommendations(user_id: str) -> list[dict[str, Any]]:
    return await get_recommendations(user_id)
