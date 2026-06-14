import pytest
from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.models import Purchase

TEST_MONGO_URL = "mongodb://root:example@localhost:27018"
TEST_DB = "recommendation_test"


@pytest.fixture(autouse=True)
async def init_and_clear():
    client = AsyncMongoClient(TEST_MONGO_URL)
    await init_beanie(database=client[TEST_DB], document_models=[Purchase])
    await client[TEST_DB]["purchases"].drop()
    yield
    await client[TEST_DB]["purchases"].drop()
    await client.aclose()
