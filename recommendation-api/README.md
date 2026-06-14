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
