from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI

from app.db import init_db
from app.recommender import get_recommendations

_mongo_client = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _mongo_client
    _mongo_client = await init_db()
    yield
    if _mongo_client is not None:
        await _mongo_client.aclose()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "recommendation-api"}


@app.get("/recommendations/{user_id}")
async def recommendations(user_id: str) -> list[dict[str, Any]]:
    return await get_recommendations(user_id)
