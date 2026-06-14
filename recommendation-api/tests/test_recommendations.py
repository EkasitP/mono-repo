import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.purchase import record_purchase


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


async def test_recommendations_empty(client):
    r = await client.get("/recommendations/nobody")
    assert r.status_code == 200 and r.json() == []


async def test_recommendations_popularity_and_exclusion(client):
    await record_purchase("user-A", "product-X", "store-1", 10)
    await record_purchase("user-A", "product-Y", "store-1", 1)
    await record_purchase("user-B", "product-Z", "store-1", 5)

    recs = (await client.get("/recommendations/user-A")).json()
    assert len(recs) == 1 and recs[0]["productId"] == "product-Z" and recs[0]["score"] == 5

    recs2 = (await client.get("/recommendations/user-B")).json()
    assert recs2[0]["productId"] == "product-X" and recs2[1]["productId"] == "product-Y"
