.PHONY: up down seed test

up:
	docker compose up -d --wait

down:
	docker compose down

seed:
	cd marketplace-api && npm run seed

test:
	cd marketplace-api && npm test
