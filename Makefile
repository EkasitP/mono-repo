.PHONY: up down seed test test-inventory

up:
	docker compose up -d --wait

down:
	docker compose down

seed:
	cd marketplace-api && npm run seed

test:
	cd marketplace-api && npm test

test-inventory:
	cd inventory-api && go test -count=1 -p 1 ./...
