from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.db import init_db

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
