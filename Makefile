.PHONY: up down seed test test-inventory test-pricing test-recommendation

up:
	docker compose up -d --wait

down:
	docker compose down

seed:
	-docker exec mono-repo-mongo-recommendation-1 mongosh -u root -p example --quiet --eval 'db.getSiblingDB("recommendation").purchases.deleteMany({})'
	-docker exec mono-repo-redis-marketplace-1 redis-cli flushall
	cd marketplace-api && npm run seed

test:
	cd marketplace-api && npm test

test-inventory:
	cd inventory-api && go test -count=1 -p 1 ./...

test-pricing:
	cd pricing-api && cargo test -- --test-threads=1

test-recommendation:
	cd recommendation-api && .venv/bin/python -m pytest -q
