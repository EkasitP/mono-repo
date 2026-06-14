# recommendation-api (Python + FastAPI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `recommendation-api` (Python/FastAPI/Beanie/MongoDB) — records purchases from `order.placed` and serves per-user product recommendations — then add a gateway `GET /recommendations` endpoint (enriched with product details) and seed demo purchases so recommendations are populated out of the box.

**Architecture:** A FastAPI service with a lifespan that connects MongoDB (Beanie ODM), and runs an aio-pika consumer (background asyncio task) that records purchases on `order.placed`. `GET /recommendations/{user_id}` runs a Mongo aggregation: top-N most-purchased products the user hasn't bought (fallback to overall top-N). The gateway (marketplace-api) gets a best-effort recommendation client + `GET /recommendations` route that joins recommendation-api's `[{productId,storeId,score}]` with the marketplace product catalog to return enriched suggestions. Schema-less (no migrations). All cross-service calls best-effort.

**Tech Stack:** Python 3.12 (host venv via pyenv 3.12.13; Docker `python:3.13-slim`), FastAPI 0.136, Beanie 2.1 (Pydantic v2 + pymongo AsyncMongoClient — NOT motor), aio-pika 9.6 (`connect_robust`), uvicorn, pytest + pytest-asyncio (asyncio_mode=auto) + httpx ASGITransport. MongoDB 7 (`mongo-recommendation`, host 27018). Port 4003. marketplace-api side: TypeScript client + Vitest.

---

## Critical environment notes (read before T2)

- **Python:** host default is 3.14, but Beanie 2.1 requires `<3.14`. Use pyenv's 3.12.13 for the venv: `~/.pyenv/versions/3.12.13/bin/python -m venv .venv` then `.venv/bin/pip` / `.venv/bin/pytest`. Do NOT use the host `python3` (3.14) — beanie won't install.
- **Beanie 2.x uses `pymongo.AsyncMongoClient`** (motor is deprecated — do NOT add motor). `Document.get_motor_collection()` still returns the raw async collection (legacy name) for aggregation + `update_one`.
- **FastAPI lifespan** (not `@app.on_event`). pytest-asyncio `asyncio_mode = auto` (no `@pytest.mark.asyncio` needed). `async with message.process()` auto-acks/nacks — do not also manually ack.
- **mongo host port 27018** (avoid any native mongod on 27017). Container stays 27017.

## Contracts locked by plans 1–3 (do not break)

- marketplace-api publishes `order.placed` to exchange `marketplace` (topic, durable), key `order.placed`, body `{orderId, userId, items:[{productId, storeId, quantity, unitPrice}]}`. The recommendation consumer records one purchase (increment quantity) per item keyed by (userId, productId).
- Gateway `GET /recommendations` (NEW, requireAuth) returns recommendations for `req.user.sub`. Best-effort — recommendation-api down → `[]`.
- Host ports in use: 5432/5433/5434/5435, 6380, 4000/4001/4002, 5672/15672. recommendation-api uses **27018** (mongo) + **4003**.

## File structure

```
recommendation-api/
├── app/{__init__,main,config,db,models,purchase,recommender,consumer}.py
├── tests/{__init__,conftest,test_health,test_recommendations,test_consumer}.py
├── requirements.txt  pytest.ini  Dockerfile  .dockerignore  .gitignore
```
marketplace-api touched: `src/config.ts` (+recommendationUrl), `src/clients/recommendation.ts` (new), `src/recommendations/routes.ts` (new), `src/app.ts` (mount), `src/seed.ts` (publish demo purchases), `tests/recommendations.test.ts` (new); `docker-compose.yml`, `Makefile`, `README.md`, `recommendation-api/README.md`.

---

### Task 1: Infra — mongo-recommendation + Makefile

**Files:** Modify `docker-compose.yml`, `Makefile`

- [ ] **Step 1:** In `docker-compose.yml`, after the `pricing-api` service and before `volumes:`, add:
```yaml
  mongo-recommendation:
    image: mongo:7
    environment:
      MONGO_INITDB_ROOT_USERNAME: root
      MONGO_INITDB_ROOT_PASSWORD: example
    # Host port 27018 to avoid any native mongod on 27017.
    ports:
      - "27018:27017"
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 10
    volumes:
      - mongodata-recommendation:/data/db
```
- [ ] **Step 2:** In the `volumes:` block add `mongodata-recommendation:`.
- [ ] **Step 3:** Makefile — `.PHONY` add `test-recommendation`; append (TAB indent):
```makefile
test-recommendation:
	cd recommendation-api && .venv/bin/python -m pytest -q
```
- [ ] **Step 4:** Bring up (controller runs in background): `docker compose up -d --wait mongo-recommendation` → healthy on `0.0.0.0:27018->27017`.
- [ ] **Step 5:** Commit:
```bash
git add docker-compose.yml Makefile
git commit -m "feat(recommendation-api): mongo-recommendation service and test target"
```

---

### Task 2: Python project + FastAPI health

**Files:** Create `recommendation-api/{requirements.txt,pytest.ini,.gitignore,app/__init__.py,app/config.py,app/main.py,tests/__init__.py,tests/test_health.py}`

- [ ] **Step 1: `recommendation-api/requirements.txt`**
```text
fastapi==0.136.3
uvicorn[standard]==0.49.0
beanie==2.1.0
aio-pika==9.6.2
pydantic==2.13.4
pydantic-settings==2.6.1
pytest==9.1.0
pytest-asyncio==1.4.0
httpx==0.28.1
```
- [ ] **Step 2: `recommendation-api/pytest.ini`**
```ini
[pytest]
asyncio_mode = auto
```
- [ ] **Step 3: `recommendation-api/.gitignore`**
```
.venv/
__pycache__/
*.pyc
```
- [ ] **Step 4:** Create venv with pyenv 3.12 + install:
```bash
cd recommendation-api
~/.pyenv/versions/3.12.13/bin/python -m venv .venv
.venv/bin/pip install -q -r requirements.txt
.venv/bin/python --version   # expect 3.12.13
```
If `~/.pyenv/versions/3.12.13` is absent, run `pyenv install 3.12.13` first. If install fails on a dep version, adjust that pin minimally and note it.

- [ ] **Step 5: `recommendation-api/app/__init__.py`** — empty. **`recommendation-api/tests/__init__.py`** — empty.

- [ ] **Step 6: `recommendation-api/app/config.py`**
```python
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    mongo_url: str = "mongodb://root:example@localhost:27018"
    mongo_db: str = "recommendation"
    rabbitmq_url: str = "amqp://guest:guest@localhost:5672/"
    top_n: int = 5


settings = Settings()
```

- [ ] **Step 7: `recommendation-api/app/main.py`** (health only — no lifespan yet so the test needs no DB):
```python
from fastapi import FastAPI

app = FastAPI()


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "recommendation-api"}
```

- [ ] **Step 8: `recommendation-api/tests/test_health.py`**
```python
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


async def test_health():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "recommendation-api"}
```

- [ ] **Step 9:** Run: `cd recommendation-api && .venv/bin/python -m pytest -q` → 1 passed. Capture.
- [ ] **Step 10:** Commit:
```bash
git add recommendation-api/requirements.txt recommendation-api/pytest.ini recommendation-api/.gitignore recommendation-api/app recommendation-api/tests
git commit -m "feat(recommendation-api): fastapi project and health endpoint"
```

---

### Task 3: Beanie model + db init + lifespan

**Files:** Create `app/models.py`, `app/db.py`; modify `app/main.py`, `tests/conftest.py` (create)

- [ ] **Step 1: `app/models.py`**
```python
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
```

- [ ] **Step 2: `app/db.py`**
```python
from beanie import init_beanie
from pymongo import AsyncMongoClient

from app.config import settings
from app.models import Purchase


async def init_db() -> AsyncMongoClient:
    client = AsyncMongoClient(settings.mongo_url)
    await init_beanie(database=client[settings.mongo_db], document_models=[Purchase])
    return client
```

- [ ] **Step 3: add a lifespan to `app/main.py`** (connect mongo + init_beanie; consumer added in T6):
```python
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
        _mongo_client.close()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "recommendation-api"}
```

- [ ] **Step 4: `recommendation-api/tests/conftest.py`** (test DB + per-test clean; the health test now triggers lifespan → needs mongo up on 27018):
```python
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
    client.close()
```
> The `test_health` test uses `ASGITransport(app=app)`; entering the AsyncClient context runs the app lifespan, which calls `init_db()` against `settings.mongo_url` (localhost:27018). Mongo must be up. The conftest fixture re-inits Beanie against the test DB so model tests use `recommendation_test`. This is consistent with how the model/recommendation tests below operate on `Purchase` directly.

- [ ] **Step 5:** Add a model test `tests/test_consumer.py` (DB round-trip — fuller record-purchase tests come in T4; this proves Beanie works):
```python
from app.models import Purchase


async def test_purchase_insert_and_find():
    await Purchase(user_id="u0", product_id="p0", store_id="s0", quantity=3).insert()
    doc = await Purchase.find_one(Purchase.user_id == "u0", Purchase.product_id == "p0")
    assert doc is not None and doc.quantity == 3
```

- [ ] **Step 6:** Run pytest → 2 passed (health + purchase insert). Requires mongo-recommendation up on 27018. Capture.
- [ ] **Step 7:** Commit:
```bash
git add recommendation-api/app recommendation-api/tests
git commit -m "feat(recommendation-api): beanie purchase model and db lifespan"
```

---

### Task 4: record_purchase (upsert + increment)

**Files:** Create `app/purchase.py`; modify `tests/test_consumer.py`

- [ ] **Step 1: `app/purchase.py`**
```python
from datetime import datetime, timezone

from app.models import Purchase


async def record_purchase(user_id: str, product_id: str, store_id: str, quantity: int) -> None:
    collection = Purchase.get_motor_collection()
    await collection.update_one(
        {"user_id": user_id, "product_id": product_id},
        {
            "$inc": {"quantity": quantity},
            "$set": {"store_id": store_id, "updated_at": datetime.now(timezone.utc)},
            "$setOnInsert": {"user_id": user_id, "product_id": product_id},
        },
        upsert=True,
    )
```

- [ ] **Step 2:** Replace `tests/test_consumer.py` with record_purchase tests:
```python
from app.models import Purchase
from app.purchase import record_purchase


async def test_record_purchase_upsert_increments():
    await record_purchase("u1", "p1", "s1", 3)
    await record_purchase("u1", "p1", "s1", 7)
    doc = await Purchase.find_one(Purchase.user_id == "u1", Purchase.product_id == "p1")
    assert doc is not None and doc.quantity == 10


async def test_record_purchase_distinct_users():
    await record_purchase("u1", "p1", "s1", 5)
    await record_purchase("u2", "p1", "s1", 2)
    docs = await Purchase.find(Purchase.product_id == "p1").to_list()
    assert {d.user_id: d.quantity for d in docs} == {"u1": 5, "u2": 2}
```

- [ ] **Step 3:** Run pytest → health + 2 record_purchase = 3 passed. Capture.
- [ ] **Step 4:** Commit:
```bash
git add recommendation-api/app/purchase.py recommendation-api/tests/test_consumer.py
git commit -m "feat(recommendation-api): record_purchase upsert increment"
```

---

### Task 5: recommender + GET /recommendations/{user_id}

**Files:** Create `app/recommender.py`, `tests/test_recommendations.py`; modify `app/main.py`

- [ ] **Step 1: `app/recommender.py`**
```python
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
    collection = Purchase.get_motor_collection()
    owned = {p.product_id for p in await Purchase.find(Purchase.user_id == user_id).to_list()}

    pipeline = [_GROUP, {"$match": {"_id.product_id": {"$nin": list(owned)}}},
                {"$sort": {"score": -1}}, {"$limit": settings.top_n}, _PROJECT]
    results = await collection.aggregate(pipeline).to_list(length=settings.top_n)

    if not results and owned:
        fallback = [_GROUP, {"$sort": {"score": -1}}, {"$limit": settings.top_n}, _PROJECT]
        results = await collection.aggregate(fallback).to_list(length=settings.top_n)
    return results
```

- [ ] **Step 2: add route to `app/main.py`** (import + endpoint):
```python
from typing import Any
from app.recommender import get_recommendations
```
```python
@app.get("/recommendations/{user_id}")
async def recommendations(user_id: str) -> list[dict[str, Any]]:
    return await get_recommendations(user_id)
```

- [ ] **Step 3: `tests/test_recommendations.py`**
```python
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
```
> The `client` fixture's AsyncClient runs the app lifespan (init_db against localhost:27018), then the autouse conftest fixture re-inits Beanie against `recommendation_test` and clears the collection. Both target the same mongo; queries in the test run against `recommendation_test`.

- [ ] **Step 4:** Run pytest → health + 2 record + 2 recommendation = 5 passed. Capture.
- [ ] **Step 5:** Commit:
```bash
git add recommendation-api/app recommendation-api/tests/test_recommendations.py
git commit -m "feat(recommendation-api): recommendations endpoint with popularity aggregation"
```

---

### Task 6: aio-pika consumer wired into lifespan

**Files:** Create `app/consumer.py`; modify `app/main.py`

- [ ] **Step 1: `app/consumer.py`**
```python
import json
import logging

import aio_pika
from aio_pika import ExchangeType

from app.config import settings
from app.purchase import record_purchase

logger = logging.getLogger(__name__)
EXCHANGE, QUEUE, RKEY = "marketplace", "recommendation.order.placed", "order.placed"


async def handle_order(payload: dict) -> None:
    user_id = payload["userId"]
    for item in payload["items"]:
        await record_purchase(user_id, item["productId"], item["storeId"], item["quantity"])
    logger.info("recorded order %s for user %s (%d items)", payload.get("orderId"), user_id, len(payload["items"]))


async def start_consumer() -> None:
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        await channel.set_qos(prefetch_count=10)
        exchange = await channel.declare_exchange(EXCHANGE, ExchangeType.TOPIC, durable=True)
        queue = await channel.declare_queue(QUEUE, durable=True)
        await queue.bind(exchange, routing_key=RKEY)
        logger.info("recommendation consumer ready on %s", QUEUE)
        async with queue.iterator() as it:
            async for message in it:
                async with message.process():
                    try:
                        await handle_order(json.loads(message.body))
                    except (KeyError, json.JSONDecodeError):
                        logger.exception("malformed order.placed discarded")
                        # swallow: don't requeue poison messages (process() would nack on raise)
```

- [ ] **Step 2: wire into `app/main.py` lifespan** — start the consumer as a task after init_db, cancel on shutdown:
```python
import asyncio
from app.consumer import start_consumer
```
Update the lifespan:
```python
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
        _mongo_client.close()
```

- [ ] **Step 3: add a handle_order test** to `tests/test_consumer.py`:
```python
from app.consumer import handle_order


async def test_handle_order_records_each_item():
    await handle_order({
        "orderId": "o1", "userId": "uX",
        "items": [
            {"productId": "pA", "storeId": "s1", "quantity": 2, "unitPrice": 9.99},
            {"productId": "pB", "storeId": "s1", "quantity": 1, "unitPrice": 5.00},
        ],
    })
    docs = await Purchase.find(Purchase.user_id == "uX").to_list()
    assert {d.product_id: d.quantity for d in docs} == {"pA": 2, "pB": 1}
```
(Ensure `from app.models import Purchase` is imported at the top of test_consumer.py.)

- [ ] **Step 4:** Run pytest → 6 passed. NOTE: the test files' AsyncClient lifespan now starts the aio-pika consumer (connect_robust to localhost:5672 — rabbitmq is up). It connects but the tests don't publish; the consumer idles and is cancelled on client close. If a test hangs on consumer startup, confirm rabbitmq is reachable on localhost:5672. Capture.
- [ ] **Step 5:** Commit:
```bash
git add recommendation-api/app recommendation-api/tests/test_consumer.py
git commit -m "feat(recommendation-api): order.placed consumer wired into lifespan"
```

---

### Task 7: Dockerfile + compose service

**Files:** Create `recommendation-api/Dockerfile`, `recommendation-api/.dockerignore`; modify `docker-compose.yml`

- [ ] **Step 1: `recommendation-api/.dockerignore`**
```
.venv
__pycache__
.git
tests
```
- [ ] **Step 2: `recommendation-api/Dockerfile`**
```dockerfile
FROM python:3.13-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ ./app/
EXPOSE 4003
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "4003"]
```
- [ ] **Step 3: add `recommendation-api` service** to `docker-compose.yml` (after `mongo-recommendation`, before `volumes:`):
```yaml
  recommendation-api:
    build: ./recommendation-api
    environment:
      MONGO_URL: mongodb://root:example@mongo-recommendation:27017
      MONGO_DB: recommendation
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672/
      PORT: "4003"
    ports:
      - "4003:4003"
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost:4003/health || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 10
    depends_on:
      mongo-recommendation:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
```
> The container has no PORT-driven uvicorn arg; it hardcodes 4003 in CMD. PORT env is informational. (Keep it simple.)
- [ ] **Step 4:** Build + run (controller, background): `docker compose up -d --build --wait recommendation-api` → healthy. Verify: `docker exec mono-repo-recommendation-api-1 curl -sf http://localhost:4003/health`.
- [ ] **Step 5:** Commit:
```bash
git add recommendation-api/Dockerfile recommendation-api/.dockerignore docker-compose.yml
git commit -m "feat(recommendation-api): dockerfile and compose service"
```

---

### Task 8: marketplace-api — recommendation client + gateway endpoint

**Files:** Modify `marketplace-api/src/config.ts`, `docker-compose.yml` (marketplace-api env); Create `marketplace-api/src/clients/recommendation.ts`, `marketplace-api/src/recommendations/routes.ts`, `marketplace-api/tests/recommendations.test.ts`; Modify `marketplace-api/src/app.ts`

- [ ] **Step 1: add `recommendationUrl` to `marketplace-api/src/config.ts`** (after inventoryUrl):
```ts
  recommendationUrl: process.env.RECOMMENDATION_API_URL ?? 'http://localhost:4003',
```
And in `docker-compose.yml`, the `marketplace-api` service `environment:` block, add:
```yaml
      RECOMMENDATION_API_URL: http://recommendation-api:4003
```

- [ ] **Step 2: `marketplace-api/src/clients/recommendation.ts`**
```ts
import { config } from '../config.js';

export type Recommendation = { productId: string; storeId: string; score: number };

/**
 * Best-effort: fetch recommendations for a user from recommendation-api.
 * Returns null on any failure (the gateway then degrades to []).
 */
export async function getRecommendations(userId: string): Promise<Recommendation[] | null> {
  try {
    const res = await fetch(`${config.recommendationUrl}/recommendations/${userId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    return Array.isArray(body) ? (body as Recommendation[]) : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 3: `marketplace-api/src/recommendations/routes.ts`** (auth'd; enrich with product details; degrade to []):
```ts
import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../auth/middleware.js';
import { getRecommendations } from '../clients/recommendation.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const recs = await getRecommendations(req.user!.sub);
  if (!recs || recs.length === 0) return res.json([]);

  const products = await prisma.product.findMany({
    where: { id: { in: recs.map((r) => r.productId) } },
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  // Enrich + preserve recommendation order; drop ids whose product no longer exists.
  const enriched = recs
    .map((r) => {
      const p = byId.get(r.productId);
      if (!p) return null;
      return { productId: p.id, name: p.name, store: p.store, score: r.score };
    })
    .filter((x) => x !== null);
  res.json(enriched);
});

export default router;
```

- [ ] **Step 4: mount in `marketplace-api/src/app.ts`** — INSERT (do not remove the 404/error handler which must stay LAST):
```ts
import recommendationRoutes from './recommendations/routes.js';
```
and after `app.use('/orders', orderRoutes);`:
```ts
  app.use('/recommendations', recommendationRoutes);
```

- [ ] **Step 5: `marketplace-api/tests/recommendations.test.ts`** (mock the client; assert auth + enrichment + degradation):
```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/recommendation.js', () => ({ getRecommendations: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { getRecommendations } from '../src/clients/recommendation.js';
import { resetDb, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();
beforeEach(async () => { await resetDb(); vi.mocked(getRecommendations).mockReset(); });

describe('GET /recommendations', () => {
  it('401 without auth', async () => {
    const res = await request(app).get('/recommendations');
    expect(res.status).toBe(401);
  });

  it('enriches recommendations with product details', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    const { token } = await createCustomer();
    vi.mocked(getRecommendations).mockResolvedValue([{ productId: product.id, storeId: store.id, score: 7 }]);

    const res = await request(app).get('/recommendations').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ productId: product.id, name: 'Coffee', score: 7 });
    expect(res.body[0].store.slug).toBe('acme');
  });

  it('degrades to [] when recommendation-api is unavailable', async () => {
    const { token } = await createCustomer();
    vi.mocked(getRecommendations).mockResolvedValue(null);
    const res = await request(app).get('/recommendations').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
```

- [ ] **Step 6:** `cd marketplace-api && npx vitest run tests/recommendations.test.ts` → 3 pass; then `npm test` → all pass (was 55; expect 58). Capture.
- [ ] **Step 7:** Commit:
```bash
git add marketplace-api/src docker-compose.yml marketplace-api/tests/recommendations.test.ts
git commit -m "feat(marketplace-api): recommendations gateway endpoint with enrichment"
```

---

### Task 9: Seed demo purchases

**Files:** Modify `marketplace-api/src/seed.ts`

- [ ] **Step 1:** In `marketplace-api/src/seed.ts`, import the publisher:
```ts
import { publishOrderPlaced, closePublisher } from './events/publisher.js';
```
After the stock+price provisioning loop (and before the final summary logs), publish a few synthetic `order.placed` events so recommendation-api has data. Map demo products by name to get ids:
```ts
  // Demo purchases: publish a few order.placed events so recommendation-api,
  // inventory-api, and pricing-api all have activity out of the box. Best-effort.
  const bySlugName = new Map(seededProducts.map((p) => [p.name, p]));
  const demoCustomer = await prisma.user.findUnique({ where: { email: 'customer@marketplace.dev' } });
  const demoBuys: Array<[string, number]> = [
    ['Ceramic Mug', 2], ['Coffee Beans 1kg', 1], ['Cordless Drill', 1], ['Screwdriver Set', 3],
  ];
  if (demoCustomer) {
    let published = 0;
    for (const [name, qty] of demoBuys) {
      const p = bySlugName.get(name);
      if (!p) continue;
      const price = PRICE_BY_NAME[name] ?? 9.99;
      try {
        await publishOrderPlaced({
          orderId: `seed-${published}`,
          userId: demoCustomer.id,
          items: [{ productId: p.id, storeId: p.storeId, quantity: qty, unitPrice: price }],
        });
        published++;
      } catch {
        /* broker down — best-effort */
      }
    }
    await closePublisher();
    console.log(`Published ${published} demo purchase events for recommendation-api`);
  }
```
> Note: these events also nudge stock (decrement) and pricing (history) for the chosen products — an expected, realistic side effect of demo purchases. `closePublisher()` lets the seed process exit cleanly.

- [ ] **Step 2:** Verify: `make seed` → prints the provisioning lines + `Published 4 demo purchase events for recommendation-api`. Then after a moment:
`docker exec mono-repo-mongo-recommendation-1 mongosh -u root -p example --quiet --eval "db.getSiblingDB('recommendation').purchases.countDocuments()"` → ≥ 4.
- [ ] **Step 3:** Commit:
```bash
git add marketplace-api/src/seed.ts
git commit -m "feat(marketplace-api): seed demo purchases for recommendations"
```

---

### Task 10: READMEs + root status

**Files:** Create `recommendation-api/README.md`; modify `README.md`

- [ ] **Step 1: `recommendation-api/README.md`**
```markdown
# recommendation-api

Python (FastAPI + Beanie) recommendation service on MongoDB. Records purchases from `order.placed`; serves per-user product suggestions.

**Port:** 4003 · **DB:** MongoDB (`mongo-recommendation`, host 27018) · **Events:** RabbitMQ (consumes `order.placed`)

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/recommendations/:userId` | Top-N popular products the user hasn't bought (`[{productId, storeId, score}]`) |

## Events

Consumes `order.placed` (exchange `marketplace`, key `order.placed`) and increments a per-(user, product) purchase count.

## Run

    make up                  # full stack (repo root)

## Test

    make test-recommendation # pytest against mongo-recommendation (needs infra up; uses pyenv 3.12 venv)
```
- [ ] **Step 2:** Root `README.md` — replace the `recommendation-api` row:
```markdown
| `recommendation-api` | Python + FastAPI | Suggestions + order.placed consumer | 4003 | ✅ plan 4 |
```
- [ ] **Step 3:** Commit:
```bash
git add recommendation-api/README.md README.md
git commit -m "docs: recommendation-api readme and root status"
```

---

### Task 11: Final verification

**Files:** none

- [ ] **Step 1: Full clean run** (controller runs docker in background):
```bash
make down
make up                                   # all 10 services healthy
cd marketplace-api && npx prisma migrate dev && cd ..
make seed                                  # provisions + publishes demo purchases
make test                                  # marketplace (58)
make test-inventory                        # go
make test-pricing                          # rust
make test-recommendation                   # python
```
Expected: all healthy; all four suites pass; seed publishes demo purchases.

- [ ] **Step 2: Recommendations E2E** (use fetch/`docker exec`, not host curl; re-`make seed` if tests wiped data, then allow a moment for the consumer):
1. Login `customer@marketplace.dev`; `GET http://localhost:4000/recommendations` with the token → a non-empty array of `{productId, name, store, score}` (the demo purchases produced popularity data; the customer's own bought products are excluded).
2. Direct check: `GET http://localhost:4003/recommendations/<customerId>` → `[{productId, storeId, score}]`.
3. Place a NEW order via `POST /orders`, then re-GET `/recommendations` → reflects updated purchase data (after the consumer processes; may need a moment).

- [ ] **Step 3: Tag completion**
```bash
git status   # clean
git commit --allow-empty -m "chore: plan 4 complete — recommendation-api"
```

---

## Spec coverage (plan 4 scope)

| Spec item | Task |
|---|---|
| recommendation-api: Python + FastAPI, Beanie, MongoDB, port 4003, schema-less | 1–7 |
| Records purchase per user from `order.placed` | 4, 6 |
| REST: get recommendations by user id | 5 |
| Gateway aggregates recommendations (enriched) | 8 |
| Seed populates recommendations (demo purchases) | 9 |
| Dockerfile per service + compose entry | 7 |
| Service README + root status | 10 |
| Deferred: redis-recommendation caching (YAGNI); sophisticated recommender algorithms | — |

## Decisions

- **Python 3.12 (pyenv) for host venv** (Beanie blocks 3.14); Docker `python:3.13-slim`.
- **Beanie 2.x with `pymongo.AsyncMongoClient`** (motor deprecated); `get_motor_collection()` for aggregation + `$inc` upsert.
- **Recommender = global popularity excluding the user's purchases**, fallback to overall top-N (simple, demo-appropriate).
- **Gateway enriches** recommendations with product name/store (user-chosen) — directly consumable by the plan-5 storefront; drops ids whose product no longer exists; degrades to `[]`.
- **Seed publishes synthetic `order.placed` events** (user-chosen) to populate recommendations out of the box — also nudges stock/pricing (expected demo side effect).
- **mongo host port 27018**; **redis-recommendation deferred** (YAGNI).
