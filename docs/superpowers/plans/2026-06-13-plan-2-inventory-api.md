# inventory-api (Go) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `inventory-api` (Go) — a stock service that serves stock-by-product to the gateway, accepts stock upserts, and decrements stock by consuming `order.placed` — then wire marketplace-api to populate stock so the cross-service browse-and-order flow shows real numbers.

**Architecture:** A small single-binary Go service (Go 1.22 stdlib `net/http` ServeMux, `pgx/v5` + sqlc, `golang-migrate`, `amqp091-go`) backed by its own `postgres-inventory`. It exposes `GET /stock/:productId`, `PUT /stock/:productId` (upsert), `GET /health`, and runs a RabbitMQ consumer that decrements stock on `order.placed` (the event marketplace-api already publishes). marketplace-api is extended (gateway-driven upsert): it best-effort-PUTs stock to inventory-api when a product is created and when seeding, so stock is provisioned without coupling databases. All cross-service calls are best-effort — inventory-api being down never fails product creation or seeding (preserves the degradation contract).

**Tech Stack:** Go 1.22, `jackc/pgx/v5` v5.10.0 (+ pgxpool), sqlc v1.31.1 (`sql_package: pgx/v5`), `golang-migrate/v4` v4.19.1 (embedded, pgx/v5 driver), `rabbitmq/amqp091-go` v1.11.0, `stretchr/testify` v1.10.0, `log/slog`. Postgres 17 (`postgres-inventory`, host port 5434). marketplace-api side: existing TypeScript clients + Vitest.

---

## Contracts locked by plan 1 (do not break)

- The gateway calls `GET {INVENTORY_API_URL}/stock/{productId}` and reads a **numeric `stock`** field; any non-2xx → treated as "unavailable" (degrades to `null`). So `GET /stock/:id` must return JSON containing `"stock": <int>` on 200, and 404 when unknown.
- marketplace-api publishes `order.placed` to exchange **`marketplace`** (topic, durable), routing key **`order.placed`**, body:
  `{ "orderId": string, "userId": string, "items": [ { "productId": string, "storeId": string, "quantity": int, "unitPrice": number } ] }`.
- Product UUIDs are minted by marketplace-api (Prisma). A product belongs to exactly one store (`Product.storeId`). Therefore inventory uses `product_id` as the stock PK (store_id is a carried column for tenant-awareness, not part of the key).
- Host ports already taken: 5432 (native), 5433 (postgres-marketplace), 6380 (redis-marketplace), 4000 (marketplace-api), 5672/15672 (rabbitmq). inventory-api uses **5434** (postgres-inventory) and **4001** (inventory-api) — both free.

## File structure

```
inventory-api/
├── cmd/server/main.go            # wiring: pool, migrate, mux, consumer, graceful shutdown
├── internal/
│   ├── db/                       # sqlc-generated (committed, never hand-edited)
│   │   ├── db.go  models.go  query.sql.go
│   ├── dbconn/pool.go            # pgxpool init from DATABASE_URL
│   ├── migrate/migrate.go        # golang-migrate embedded runner
│   ├── handler/stock.go          # /health, GET/PUT /stock/{productId}
│   ├── handler/stock_test.go     # handler tests (real DB)
│   ├── consumer/consumer.go      # amqp091 consumer + decrement
│   └── consumer/consumer_test.go # decrement-clamp test (real DB)
├── migrations/000001_create_stock.{up,down}.sql
├── query.sql  sqlc.yaml
├── Dockerfile  .dockerignore  go.mod  go.sum
```

marketplace-api files touched (gateway-driven upsert):
- `marketplace-api/src/clients/inventory.ts` — add `upsertStock`
- `marketplace-api/src/products/routes.ts` — POST best-effort upsert
- `marketplace-api/src/seed.ts` — push stock for seeded products
- `marketplace-api/tests/products.test.ts` — mock + assert upsert wiring
- `docker-compose.yml`, `Makefile`, `README.md`, `inventory-api/README.md`

---

### Task 1: Infra — postgres-inventory + Makefile

**Files:**
- Modify: `docker-compose.yml`
- Modify: `Makefile`

- [ ] **Step 1: Add `postgres-inventory` service**

In `docker-compose.yml`, after the `rabbitmq` service block and before the `marketplace-api` service, insert:

```yaml
  postgres-inventory:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: inventory
      POSTGRES_PASSWORD: inventory
      POSTGRES_DB: inventory
    # Host port 5434 — clear of native Postgres (5432) and postgres-marketplace (5433).
    ports:
      - "5434:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U inventory -d inventory"]
      interval: 5s
      timeout: 3s
      retries: 10
    volumes:
      - pgdata-inventory:/var/lib/postgresql/data

```

- [ ] **Step 2: Add the volume**

In the `volumes:` block at the bottom, add `pgdata-inventory:`:

```yaml
volumes:
  pgdata-marketplace:
  rabbitmq-data:
  pgdata-inventory:
```

- [ ] **Step 3: Add Makefile target**

Append to `Makefile` (use a TAB for the recipe indent):

```makefile
test-inventory:
	cd inventory-api && go test -count=1 -p 1 ./...
```

And add `test-inventory` to `.PHONY`:

```makefile
.PHONY: up down seed test test-inventory
```

- [ ] **Step 4: Bring up the new DB**

Run: `docker compose up -d --wait postgres-inventory`
Expected: exits 0; `docker ps` shows `postgres-inventory` healthy on `0.0.0.0:5434->5432`.

- [ ] **Step 5: Commit**

```bash
git add docker-compose.yml Makefile
git commit -m "feat(inventory-api): postgres-inventory service and test target"
```

---

### Task 2: Go module + health endpoint

**Files:**
- Create: `inventory-api/go.mod`
- Create: `inventory-api/cmd/server/main.go`
- Create: `inventory-api/internal/handler/stock.go`
- Test: `inventory-api/internal/handler/health_test.go`

- [ ] **Step 1: Init the module**

Run from repo root:
```bash
mkdir -p inventory-api && cd inventory-api && go mod init inventory-api && cd ..
```
This creates `inventory-api/go.mod` with `module inventory-api` and `go 1.22` (or your installed 1.22+).

- [ ] **Step 2: Write the failing health test** — `inventory-api/internal/handler/health_test.go`

```go
package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"inventory-api/internal/handler"
)

func TestHealth(t *testing.T) {
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, nil)

	req := httptest.NewRequest("GET", "/health", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body["status"] != "ok" || body["service"] != "inventory-api" {
		t.Fatalf("body = %v, want status=ok service=inventory-api", body)
	}
}
```

- [ ] **Step 3: Run it to verify it fails**

Run: `cd inventory-api && go test ./internal/handler/`
Expected: FAIL — `handler.RegisterRoutes` undefined (package doesn't compile).

- [ ] **Step 4: Write `inventory-api/internal/handler/stock.go` (health route only for now)**

```go
package handler

import (
	"encoding/json"
	"net/http"
)

// RegisterRoutes wires all inventory routes onto mux. q may be nil for routes
// that don't touch the database (e.g. /health) — stock routes are added in a
// later task once the db layer exists.
func RegisterRoutes(mux *http.ServeMux, q any) {
	mux.HandleFunc("GET /health", handleHealth)
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{
		"status":  "ok",
		"service": "inventory-api",
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
```

> Note: the `q any` placeholder is replaced with the real `db.Querier` type in Task 5. This keeps Task 2 compilable before the db package exists.

- [ ] **Step 5: Write minimal `inventory-api/cmd/server/main.go`**

```go
package main

import (
	"log/slog"
	"net/http"
	"os"

	"inventory-api/internal/handler"
)

func main() {
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, nil)

	addr := ":" + getEnv("PORT", "4001")
	slog.Info("inventory-api listening", "addr", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		slog.Error("server error", "err", err)
		os.Exit(1)
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd inventory-api && go mod tidy && go test ./internal/handler/`
Expected: PASS (1 test). `go mod tidy` writes `go.sum` (no deps yet beyond stdlib, so go.sum may be empty/absent — that's fine).

- [ ] **Step 7: Commit**

```bash
git add inventory-api/go.mod inventory-api/cmd inventory-api/internal
git commit -m "feat(inventory-api): go module and health endpoint"
```

---

### Task 3: Schema migration + sqlc generation

**Files:**
- Create: `inventory-api/migrations/000001_create_stock.up.sql`
- Create: `inventory-api/migrations/000001_create_stock.down.sql`
- Create: `inventory-api/query.sql`
- Create: `inventory-api/sqlc.yaml`
- Create (generated): `inventory-api/internal/db/*`

- [ ] **Step 1: Write the up migration** — `inventory-api/migrations/000001_create_stock.up.sql`

```sql
CREATE TABLE stock (
    product_id  UUID        PRIMARY KEY,
    store_id    UUID        NOT NULL,
    quantity    INTEGER     NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stock_store_id_idx ON stock (store_id);
```

> `product_id` is the PK: a product belongs to one store and the gateway looks up by product id. `store_id` is carried for tenant-awareness and indexed for store-scoped queries. The `CHECK (quantity >= 0)` is a DB-level safety net for the decrement clamp.

- [ ] **Step 2: Write the down migration** — `inventory-api/migrations/000001_create_stock.down.sql`

```sql
DROP TABLE IF EXISTS stock;
```

- [ ] **Step 3: Write `inventory-api/query.sql`**

```sql
-- name: GetStock :one
SELECT product_id, store_id, quantity, updated_at
FROM stock
WHERE product_id = $1;

-- name: UpsertStock :one
INSERT INTO stock (product_id, store_id, quantity, updated_at)
VALUES ($1, $2, $3, NOW())
ON CONFLICT (product_id)
DO UPDATE SET
    store_id   = EXCLUDED.store_id,
    quantity   = EXCLUDED.quantity,
    updated_at = NOW()
RETURNING product_id, store_id, quantity, updated_at;

-- name: DecrementStock :one
UPDATE stock
SET
    quantity   = GREATEST(0, quantity - $2),
    updated_at = NOW()
WHERE product_id = $1
RETURNING product_id, store_id, quantity, updated_at;
```

- [ ] **Step 4: Write `inventory-api/sqlc.yaml`**

```yaml
version: "2"
sql:
  - engine: "postgresql"
    queries: "query.sql"
    schema: "migrations"
    gen:
      go:
        package: "db"
        out: "internal/db"
        sql_package: "pgx/v5"
        emit_json_tags: true
        emit_interface: true
```

- [ ] **Step 5: Generate the db package**

Ensure sqlc is installed: `go install github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1` (adds `sqlc` to `$(go env GOPATH)/bin`; ensure that's on PATH).
Run: `cd inventory-api && sqlc generate`
Expected: creates `internal/db/db.go`, `internal/db/models.go`, `internal/db/query.sql.go`. The `Stock` model has `ProductID pgtype.UUID`, `StoreID pgtype.UUID`, `Quantity int32`, `UpdatedAt pgtype.Timestamptz`. A `Querier` interface is generated with `GetStock`, `UpsertStock`, `DecrementStock`.

- [ ] **Step 6: Tidy deps and verify it compiles**

Run: `cd inventory-api && go mod tidy && go build ./...`
Expected: pulls `github.com/jackc/pgx/v5`; builds clean.

- [ ] **Step 7: Commit**

```bash
git add inventory-api/migrations inventory-api/query.sql inventory-api/sqlc.yaml inventory-api/internal/db inventory-api/go.mod inventory-api/go.sum
git commit -m "feat(inventory-api): stock schema, sqlc queries, generated db layer"
```

---

### Task 4: pgxpool + embedded migrations

**Files:**
- Create: `inventory-api/internal/dbconn/pool.go`
- Create: `inventory-api/internal/migrate/migrate.go`

- [ ] **Step 1: Write `inventory-api/internal/dbconn/pool.go`**

```go
package dbconn

import (
	"context"
	"fmt"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
)

// New builds a pgxpool from DATABASE_URL and verifies connectivity.
func New(ctx context.Context) (*pgxpool.Pool, error) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return nil, fmt.Errorf("DATABASE_URL not set")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, fmt.Errorf("parse config: %w", err)
	}
	cfg.MaxConns = 10
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("new pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping: %w", err)
	}
	return pool, nil
}
```

- [ ] **Step 2: Write `inventory-api/internal/migrate/migrate.go`**

```go
package migrate

import (
	"errors"
	"fmt"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	_ "github.com/golang-migrate/migrate/v4/source/file"
)

// Run applies all up migrations from the given directory. Idempotent.
func Run(databaseURL, migrationsDir string) error {
	m, err := migrate.New("file://"+migrationsDir, databaseURL)
	if err != nil {
		return fmt.Errorf("migrate.New: %w", err)
	}
	defer m.Close()
	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return fmt.Errorf("migrate.Up: %w", err)
	}
	return nil
}
```

- [ ] **Step 3: Tidy + build**

Run: `cd inventory-api && go mod tidy && go build ./...`
Expected: pulls `golang-migrate/v4`; builds clean.

- [ ] **Step 4: Apply migrations to postgres-inventory (sanity check)**

Run:
```bash
cd inventory-api && go run - <<'EOF'
package main
import ("inventory-api/internal/migrate"; "log")
func main() {
  if err := migrate.Run("postgresql://inventory:inventory@localhost:5434/inventory?sslmode=disable", "migrations"); err != nil { log.Fatal(err) }
  log.Println("migrations ok")
}
EOF
```
Expected: prints `migrations ok`. Verify: `docker exec mono-repo-postgres-inventory-1 psql -U inventory -d inventory -tAc "select count(*) from stock;"` prints `0`.

> If your Go version rejects `go run -` stdin, instead write the snippet to `inventory-api/tmp_migrate.go`, run `go run ./tmp_migrate.go`, then delete it (do not commit it).

- [ ] **Step 5: Commit**

```bash
git add inventory-api/internal/dbconn inventory-api/internal/migrate inventory-api/go.mod inventory-api/go.sum
git commit -m "feat(inventory-api): pgxpool and embedded migration runner"
```

---

### Task 5: GET /stock/:productId

**Files:**
- Modify: `inventory-api/internal/handler/stock.go`
- Test: `inventory-api/internal/handler/stock_test.go`

- [ ] **Step 1: Write the failing test** — `inventory-api/internal/handler/stock_test.go`

```go
package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"inventory-api/internal/db"
	"inventory-api/internal/handler"
	"inventory-api/internal/migrate"
)

var testPool *pgxpool.Pool

const (
	testDSN  = "postgresql://inventory:inventory@localhost:5434/inventory?sslmode=disable"
	productA = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
	storeA   = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
)

func TestMain(m *testing.M) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = testDSN
	}
	if err := migrate.Run(dsn, "../../migrations"); err != nil {
		panic("migrate: " + err.Error())
	}
	var err error
	testPool, err = pgxpool.New(context.Background(), dsn)
	if err != nil {
		panic("pool: " + err.Error())
	}
	code := m.Run()
	testPool.Close()
	os.Exit(code)
}

func truncate(t *testing.T) {
	t.Helper()
	_, err := testPool.Exec(context.Background(), "TRUNCATE stock")
	require.NoError(t, err)
}

func TestGetStock(t *testing.T) {
	truncate(t)
	_, err := testPool.Exec(context.Background(),
		`INSERT INTO stock(product_id, store_id, quantity) VALUES($1,$2,$3)`,
		productA, storeA, 42)
	require.NoError(t, err)

	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, db.New(testPool))

	t.Run("found", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/stock/"+productA, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		var body map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.Equal(t, float64(42), body["stock"])
		assert.Equal(t, productA, body["productId"])
		assert.Equal(t, storeA, body["storeId"])
	})

	t.Run("not found", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/stock/00000000-0000-0000-0000-000000000000", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("bad uuid", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/stock/not-a-uuid", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusBadRequest, rec.Code)
	})
}
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd inventory-api && go test ./internal/handler/`
Expected: FAIL — `RegisterRoutes` doesn't accept `db.Querier` yet / no `GET /stock` route.

- [ ] **Step 3: Rewrite `inventory-api/internal/handler/stock.go`**

```go
package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"inventory-api/internal/db"
)

type StockHandler struct {
	q db.Querier
}

// RegisterRoutes wires all inventory routes. q may be nil only if no stock
// route is exercised (e.g. a health-only test).
func RegisterRoutes(mux *http.ServeMux, q db.Querier) {
	mux.HandleFunc("GET /health", handleHealth)
	if q == nil {
		return
	}
	h := &StockHandler{q: q}
	mux.HandleFunc("GET /stock/{productId}", h.GetStock)
}

func handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "inventory-api"})
}

func (h *StockHandler) GetStock(w http.ResponseWriter, r *http.Request) {
	var pid pgtype.UUID
	if err := pid.Scan(r.PathValue("productId")); err != nil {
		http.Error(w, "invalid productId", http.StatusBadRequest)
		return
	}
	row, err := h.q.GetStock(r.Context(), pid)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"productId": row.ProductID.String(),
		"storeId":   row.StoreID.String(),
		"stock":     row.Quantity,
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
```

> `health_test.go` calls `RegisterRoutes(mux, nil)` — the `q == nil` guard keeps that working.

- [ ] **Step 4: Update `cmd/server/main.go` to pass `nil` still compiles**

`main.go` currently calls `handler.RegisterRoutes(mux, nil)`. With the new signature `q db.Querier`, `nil` is still valid. Leave it for now — Task 8 wires the real querier. Verify build: `cd inventory-api && go build ./...`.

- [ ] **Step 5: Run tests to verify pass**

Run: `cd inventory-api && go test ./internal/handler/`
Expected: PASS (health + GetStock found/not-found/bad-uuid).

- [ ] **Step 6: Commit**

```bash
git add inventory-api/internal/handler inventory-api/go.mod inventory-api/go.sum
git commit -m "feat(inventory-api): GET /stock/:productId backed by sqlc"
```

---

### Task 6: PUT /stock/:productId (upsert)

**Files:**
- Modify: `inventory-api/internal/handler/stock.go`
- Modify: `inventory-api/internal/handler/stock_test.go`

- [ ] **Step 1: Add the failing test** — append to `stock_test.go`

```go
func TestPutStock(t *testing.T) {
	truncate(t)
	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, db.New(testPool))

	put := func(pid, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("PUT", "/stock/"+pid, strings.NewReader(body))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	t.Run("creates then updates (upsert)", func(t *testing.T) {
		rec := put(productA, `{"storeId":"`+storeA+`","quantity":100}`)
		assert.Equal(t, http.StatusOK, rec.Code)
		var body map[string]any
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.Equal(t, float64(100), body["stock"])

		rec = put(productA, `{"storeId":"`+storeA+`","quantity":7}`)
		assert.Equal(t, http.StatusOK, rec.Code)
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.Equal(t, float64(7), body["stock"])
	})

	t.Run("bad body 400", func(t *testing.T) {
		rec := put(productA, `not json`)
		assert.Equal(t, http.StatusBadRequest, rec.Code)
	})
}
```

Add `"strings"` to the test file imports.

- [ ] **Step 2: Run to verify fail**

Run: `cd inventory-api && go test ./internal/handler/ -run TestPutStock`
Expected: FAIL — no `PUT /stock` route (405/404).

- [ ] **Step 3: Add the PUT route + handler** in `stock.go`

In `RegisterRoutes`, after the GET registration add:
```go
	mux.HandleFunc("PUT /stock/{productId}", h.PutStock)
```

Add the handler:
```go
func (h *StockHandler) PutStock(w http.ResponseWriter, r *http.Request) {
	var pid pgtype.UUID
	if err := pid.Scan(r.PathValue("productId")); err != nil {
		http.Error(w, "invalid productId", http.StatusBadRequest)
		return
	}
	var body struct {
		StoreID  string `json:"storeId"`
		Quantity int32  `json:"quantity"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	var sid pgtype.UUID
	if err := sid.Scan(body.StoreID); err != nil {
		http.Error(w, "invalid storeId", http.StatusBadRequest)
		return
	}
	row, err := h.q.UpsertStock(r.Context(), db.UpsertStockParams{
		ProductID: pid,
		StoreID:   sid,
		Quantity:  body.Quantity,
	})
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"productId": row.ProductID.String(),
		"storeId":   row.StoreID.String(),
		"stock":     row.Quantity,
	})
}
```

- [ ] **Step 4: Run to verify pass**

Run: `cd inventory-api && go test ./internal/handler/`
Expected: PASS (all handler tests).

- [ ] **Step 5: Commit**

```bash
git add inventory-api/internal/handler
git commit -m "feat(inventory-api): PUT /stock/:productId upsert"
```

---

### Task 7: order.placed consumer (decrement)

**Files:**
- Create: `inventory-api/internal/consumer/consumer.go`
- Test: `inventory-api/internal/consumer/consumer_test.go`

- [ ] **Step 1: Write the failing decrement test** — `inventory-api/internal/consumer/consumer_test.go`

```go
package consumer_test

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"inventory-api/internal/consumer"
	"inventory-api/internal/db"
	"inventory-api/internal/migrate"
)

var testPool *pgxpool.Pool

const (
	testDSN  = "postgresql://inventory:inventory@localhost:5434/inventory?sslmode=disable"
	productA = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
	storeA   = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11"
)

func TestMain(m *testing.M) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = testDSN
	}
	if err := migrate.Run(dsn, "../../migrations"); err != nil {
		panic("migrate: " + err.Error())
	}
	var err error
	testPool, err = pgxpool.New(context.Background(), dsn)
	if err != nil {
		panic("pool: " + err.Error())
	}
	code := m.Run()
	testPool.Close()
	os.Exit(code)
}

func TestApplyOrderDecrementsAndClamps(t *testing.T) {
	_, err := testPool.Exec(context.Background(), "TRUNCATE stock")
	require.NoError(t, err)
	q := db.New(testPool)
	ctx := context.Background()

	var pid, sid pgtype.UUID
	require.NoError(t, pid.Scan(productA))
	require.NoError(t, sid.Scan(storeA))
	_, err = q.UpsertStock(ctx, db.UpsertStockParams{ProductID: pid, StoreID: sid, Quantity: 5})
	require.NoError(t, err)

	c := consumer.New("", q) // url unused for ApplyOrder

	// decrement by 3 -> 2
	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		OrderID: "o1", UserID: "u1",
		Items: []consumer.OrderItem{{ProductID: productA, StoreID: storeA, Quantity: 3}},
	}))
	got, err := q.GetStock(ctx, pid)
	require.NoError(t, err)
	assert.Equal(t, int32(2), got.Quantity)

	// decrement by 99 -> clamp 0
	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		Items: []consumer.OrderItem{{ProductID: productA, StoreID: storeA, Quantity: 99}},
	}))
	got, err = q.GetStock(ctx, pid)
	require.NoError(t, err)
	assert.Equal(t, int32(0), got.Quantity)

	// unknown product -> no error (skip)
	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		Items: []consumer.OrderItem{{ProductID: "00000000-0000-0000-0000-000000000000", StoreID: storeA, Quantity: 1}},
	}))
}
```

- [ ] **Step 2: Run to verify fail**

Run: `cd inventory-api && go test ./internal/consumer/`
Expected: FAIL — `consumer` package doesn't exist.

- [ ] **Step 3: Write `inventory-api/internal/consumer/consumer.go`**

```go
package consumer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	amqp "github.com/rabbitmq/amqp091-go"

	"inventory-api/internal/db"
)

const (
	exchange   = "marketplace"
	routingKey = "order.placed"
	queueName  = "inventory.order.placed"
	prefetch   = 10
)

type OrderItem struct {
	ProductID string  `json:"productId"`
	StoreID   string  `json:"storeId"`
	Quantity  int32   `json:"quantity"`
	UnitPrice float64 `json:"unitPrice"`
}

type OrderPlaced struct {
	OrderID string      `json:"orderId"`
	UserID  string      `json:"userId"`
	Items   []OrderItem `json:"items"`
}

type Consumer struct {
	url string
	q   db.Querier
}

func New(url string, q db.Querier) *Consumer {
	return &Consumer{url: url, q: q}
}

// ApplyOrder decrements stock for each item. Unknown products are skipped
// (an order may reference a product whose stock was never provisioned).
func (c *Consumer) ApplyOrder(ctx context.Context, ev OrderPlaced) error {
	for _, item := range ev.Items {
		var pid pgtype.UUID
		if err := pid.Scan(item.ProductID); err != nil {
			slog.Warn("invalid productId, skipping", "productId", item.ProductID)
			continue
		}
		_, err := c.q.DecrementStock(ctx, db.DecrementStockParams{ProductID: pid, Quantity: item.Quantity})
		if errors.Is(err, pgx.ErrNoRows) {
			slog.Warn("no stock row for product, skipping", "productId", item.ProductID)
			continue
		}
		if err != nil {
			return fmt.Errorf("decrement %s: %w", item.ProductID, err)
		}
	}
	return nil
}

// Run consumes order.placed until ctx is cancelled, reconnecting with backoff.
func (c *Consumer) Run(ctx context.Context) {
	backoff := time.Second
	for {
		if err := c.runOnce(ctx); err != nil {
			select {
			case <-ctx.Done():
				return
			default:
			}
			slog.Error("consumer error; reconnecting", "err", err, "backoff", backoff)
			select {
			case <-time.After(backoff):
			case <-ctx.Done():
				return
			}
			if backoff < 30*time.Second {
				backoff *= 2
			}
			continue
		}
		return // clean ctx cancellation
	}
}

func (c *Consumer) runOnce(ctx context.Context) error {
	conn, err := amqp.Dial(c.url)
	if err != nil {
		return fmt.Errorf("dial: %w", err)
	}
	defer conn.Close()
	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("channel: %w", err)
	}
	defer ch.Close()
	if err := ch.ExchangeDeclare(exchange, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("exchange: %w", err)
	}
	q, err := ch.QueueDeclare(queueName, true, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("queue: %w", err)
	}
	if err := ch.QueueBind(q.Name, routingKey, exchange, false, nil); err != nil {
		return fmt.Errorf("bind: %w", err)
	}
	if err := ch.Qos(prefetch, 0, false); err != nil {
		return fmt.Errorf("qos: %w", err)
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consume: %w", err)
	}
	connClose := conn.NotifyClose(make(chan *amqp.Error, 1))
	slog.Info("consumer ready", "queue", q.Name)

	for {
		select {
		case <-ctx.Done():
			return nil
		case e := <-connClose:
			if e != nil {
				return fmt.Errorf("conn closed: %w", e)
			}
			return fmt.Errorf("conn closed")
		case msg, ok := <-msgs:
			if !ok {
				return fmt.Errorf("delivery channel closed")
			}
			var ev OrderPlaced
			if err := json.Unmarshal(msg.Body, &ev); err != nil {
				slog.Warn("malformed message discarded", "err", err)
				_ = msg.Ack(false)
				continue
			}
			if err := c.ApplyOrder(ctx, ev); err != nil {
				slog.Error("apply failed; nack", "err", err)
				_ = msg.Nack(false, false)
				continue
			}
			_ = msg.Ack(false)
		}
	}
}
```

- [ ] **Step 4: Tidy + run tests**

Run: `cd inventory-api && go mod tidy && go test ./internal/consumer/`
Expected: pulls `amqp091-go`; PASS (decrement → 2, clamp → 0, unknown skipped).

- [ ] **Step 5: Commit**

```bash
git add inventory-api/internal/consumer inventory-api/go.mod inventory-api/go.sum
git commit -m "feat(inventory-api): order.placed consumer with stock decrement"
```

---

### Task 8: Wire main.go (pool + migrate + http + consumer + shutdown)

**Files:**
- Modify: `inventory-api/cmd/server/main.go`

- [ ] **Step 1: Rewrite `cmd/server/main.go`**

```go
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"inventory-api/internal/consumer"
	"inventory-api/internal/db"
	"inventory-api/internal/dbconn"
	"inventory-api/internal/handler"
	"inventory-api/internal/migrate"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	dsn := os.Getenv("DATABASE_URL")
	if err := migrate.Run(dsn, "migrations"); err != nil {
		slog.Error("migrations failed", "err", err)
		os.Exit(1)
	}

	pool, err := dbconn.New(ctx)
	if err != nil {
		slog.Error("db pool failed", "err", err)
		os.Exit(1)
	}
	queries := db.New(pool)

	mux := http.NewServeMux()
	handler.RegisterRoutes(mux, queries)
	srv := &http.Server{Addr: ":" + getEnv("PORT", "4001"), Handler: mux}

	cons := consumer.New(os.Getenv("RABBITMQ_URL"), queries)
	consumerDone := make(chan struct{})
	go func() { cons.Run(ctx); close(consumerDone) }()

	go func() {
		slog.Info("inventory-api listening", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("http error", "err", err)
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	<-consumerDone
	pool.Close()
	slog.Info("shutdown complete")
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
```

- [ ] **Step 2: Build + vet + full test**

Run: `cd inventory-api && go build ./... && go vet ./... && go test -count=1 -p 1 ./...`
Expected: builds clean; all handler + consumer tests PASS. (Requires postgres-inventory up on 5434.)

- [ ] **Step 3: Commit**

```bash
git add inventory-api/cmd/server/main.go
git commit -m "feat(inventory-api): wire server, consumer, graceful shutdown"
```

---

### Task 9: Dockerfile + compose service entry

**Files:**
- Create: `inventory-api/Dockerfile`
- Create: `inventory-api/.dockerignore`
- Modify: `docker-compose.yml`

- [ ] **Step 1: Create `inventory-api/.dockerignore`**

```
.git
*_test.go
```

- [ ] **Step 2: Create `inventory-api/Dockerfile`**

```dockerfile
FROM golang:1.22-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /inventory-api ./cmd/server

FROM alpine:3.20
RUN apk add --no-cache ca-certificates wget
WORKDIR /app
COPY --from=builder /inventory-api ./inventory-api
COPY migrations/ ./migrations/
EXPOSE 4001
ENTRYPOINT ["./inventory-api"]
```

> Generated sqlc files are committed, so the build does not run sqlc. The binary applies migrations at startup from the copied `migrations/` dir.

- [ ] **Step 3: Add `inventory-api` service to `docker-compose.yml`** (after the `marketplace-api` service, before `volumes:`)

```yaml
  inventory-api:
    build: ./inventory-api
    environment:
      DATABASE_URL: postgresql://inventory:inventory@postgres-inventory:5432/inventory?sslmode=disable
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
      PORT: "4001"
    ports:
      - "4001:4001"
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:4001/health || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 10
    depends_on:
      postgres-inventory:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
```

- [ ] **Step 4: Build + run + verify** (run via background per local docker constraints; do not block the session)

Run: `docker compose up -d --build --wait inventory-api`
Expected: exits 0; container healthy.
Verify health (use a method that bypasses any curl hook, e.g. from inside the container): `docker exec mono-repo-inventory-api-1 wget -qO- http://localhost:4001/health`
Expected: `{"status":"ok","service":"inventory-api"}`.

- [ ] **Step 5: Commit**

```bash
git add inventory-api/Dockerfile inventory-api/.dockerignore docker-compose.yml
git commit -m "feat(inventory-api): dockerfile and compose service"
```

---

### Task 10: marketplace-api — upsertStock client + POST /products wiring

**Files:**
- Modify: `marketplace-api/src/clients/inventory.ts`
- Modify: `marketplace-api/src/products/routes.ts`
- Modify: `marketplace-api/tests/products.test.ts`

- [ ] **Step 1: Add `upsertStock` to `marketplace-api/src/clients/inventory.ts`**

Replace the file with:
```ts
import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getStock(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.inventoryUrl}/stock/${productId}`, 'stock');
}

/**
 * Best-effort: push initial/updated stock to inventory-api. Never throws — a
 * failure (service down, timeout) is swallowed so product creation/seeding is
 * not coupled to inventory-api availability. Returns true on a 2xx.
 */
export async function upsertStock(
  productId: string,
  storeId: string,
  quantity: number,
): Promise<boolean> {
  try {
    const res = await fetch(`${config.inventoryUrl}/stock/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId, quantity }),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
```

- [ ] **Step 2: Add the failing test** — in `marketplace-api/tests/products.test.ts`

At the top of the file (with the other imports), add a mock for the inventory client and import the mocked fn:
```ts
import { vi } from 'vitest';
vi.mock('../src/clients/inventory.js', () => ({
  getStock: vi.fn(),
  upsertStock: vi.fn().mockResolvedValue(true),
}));
import { upsertStock } from '../src/clients/inventory.js';
```
> If `vitest` named imports (`describe/it/expect/beforeEach`) are already imported at the top, add `vi` to that existing import instead of a second line.

Add this test inside `describe('POST /products', ...)`:
```ts
  it('provisions initial stock in inventory-api on create (best-effort)', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Kettle' });
    expect(res.status).toBe(201);
    expect(vi.mocked(upsertStock)).toHaveBeenCalledWith(res.body.id, store.id, expect.any(Number));
  });

  it('still creates the product when inventory upsert fails', async () => {
    vi.mocked(upsertStock).mockResolvedValueOnce(false);
    const { token } = await createStoreWithOwner('bolt');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Whisk' });
    expect(res.status).toBe(201);
  });
```

- [ ] **Step 3: Run to verify fail**

Run: `cd marketplace-api && npx vitest run tests/products.test.ts`
Expected: FAIL — `upsertStock` never called (POST doesn't wire it yet).

- [ ] **Step 4: Wire POST /products** in `marketplace-api/src/products/routes.ts`

Add the import:
```ts
import { upsertStock } from '../clients/inventory.js';
```
Add a default near the top of the file (after imports):
```ts
const DEFAULT_INITIAL_STOCK = 100;
```
In the `POST /` handler, after `const product = await prisma.product.create({...})` and before `res.status(201).json(product)`, add:
```ts
  // Gateway-driven provisioning: seed inventory-api with initial stock for the
  // new product. Best-effort — upsertStock never throws, so inventory-api being
  // down does not fail product creation.
  await upsertStock(product.id, product.storeId, DEFAULT_INITIAL_STOCK);
```

- [ ] **Step 5: Run to verify pass + full suite**

Run: `cd marketplace-api && npx vitest run tests/products.test.ts` → PASS.
Then `cd marketplace-api && npm test` → all pass (prior 52 + 2 new = 54).

- [ ] **Step 6: Commit**

```bash
git add marketplace-api/src/clients/inventory.ts marketplace-api/src/products/routes.ts marketplace-api/tests/products.test.ts
git commit -m "feat(marketplace-api): provision inventory stock on product create"
```

---

### Task 11: marketplace-api — seed stock into inventory-api

**Files:**
- Modify: `marketplace-api/src/seed.ts`

- [ ] **Step 1: Push stock during seed** — in `marketplace-api/src/seed.ts`

Add the import at the top:
```ts
import { upsertStock } from './clients/inventory.js';
```
The seed currently creates products via `prisma.product.createMany(...)`. `createMany` does not return rows, so after it, fetch the created products and upsert stock for each. Replace the `createMany` block's trailing section: after the `await prisma.product.createMany({ data: [...] });` call, add:
```ts
  // Provision stock in inventory-api for each seeded product (best-effort).
  // Varied quantities make the demo catalog show realistic numbers.
  const STOCK_BY_NAME: Record<string, number> = {
    'Coffee Beans 1kg': 50,
    'Ceramic Mug': 200,
    'French Press': 30,
    'Cordless Drill': 15,
    'Screwdriver Set': 80,
    'Tape Measure': 120,
  };
  const products = await prisma.product.findMany({ select: { id: true, storeId: true, name: true } });
  let provisioned = 0;
  for (const p of products) {
    const qty = STOCK_BY_NAME[p.name] ?? 100;
    if (await upsertStock(p.id, p.storeId, qty)) provisioned++;
  }
  console.log(`Provisioned stock for ${provisioned}/${products.length} products in inventory-api`);
```

> The existing summary `console.log` lines stay. If inventory-api is down during seed, `provisioned` will be 0 and the seed still completes (best-effort) — re-run `make seed` once inventory-api is healthy.

- [ ] **Step 2: Verify** (requires inventory-api + postgres-inventory + marketplace DB up)

Run: `make seed`
Expected: prints the existing "Seeded: ..." lines AND `Provisioned stock for 6/6 products in inventory-api`.
Verify a row landed: `docker exec mono-repo-postgres-inventory-1 psql -U inventory -d inventory -tAc "select count(*) from stock;"` → `6`.

- [ ] **Step 3: Commit**

```bash
git add marketplace-api/src/seed.ts
git commit -m "feat(marketplace-api): seed stock into inventory-api"
```

---

### Task 12: READMEs + root status

**Files:**
- Create: `inventory-api/README.md`
- Modify: `README.md`

- [ ] **Step 1: Create `inventory-api/README.md`**

```markdown
# inventory-api

Go (net/http + pgx + sqlc) stock service. Owns stock levels per product; decrements on `order.placed`.

**Port:** 4001 · **DB:** PostgreSQL (`postgres-inventory`, host 5434) · **Events:** RabbitMQ (consumes `order.placed`)

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/stock/:productId` | Stock for a product (`{productId, storeId, stock}`) or 404 |
| PUT | `/stock/:productId` | Upsert stock (`{storeId, quantity}`) — called by the gateway |

## Events

Consumes `order.placed` (exchange `marketplace`, key `order.placed`) and decrements `quantity` per line item (clamped at 0).

## Run

    make up                  # full stack (repo root)
    # migrations run automatically on container start

## Test

    make test-inventory      # go test against postgres-inventory (needs infra up)
```

- [ ] **Step 2: Update the root `README.md` services table** — set inventory-api status:

Replace the `inventory-api` row with:
```markdown
| `inventory-api` | Go | Stock levels + order.placed consumer | 4001 | ✅ plan 2 |
```

- [ ] **Step 3: Commit**

```bash
git add inventory-api/README.md README.md
git commit -m "docs: inventory-api readme and root status"
```

---

### Task 13: Final verification (cross-service flow)

**Files:** none (verification only)

- [ ] **Step 1: Full clean run** (run docker steps in background per local constraints)

```bash
make down
make up                                   # all 6 services healthy (incl. inventory-api)
cd marketplace-api && npx prisma migrate dev && cd ..
make seed                                  # seeds marketplace + provisions inventory stock
make test                                  # marketplace-api suite (54)
make test-inventory                        # inventory-api suite
```
Expected: all containers healthy; both suites pass; seed reports `Provisioned stock for 6/6`.

- [ ] **Step 2: Cross-service smoke test** (use fetch/`docker exec`, not host curl, to avoid the curl hook; re-run `make seed` first if tests wiped data)

1. Browse shows real stock:
   `GET http://localhost:4000/products` → each product now has a numeric `stock` (e.g. 50, 200, …) instead of `null`. (`price` stays `null` until plan 3.)
2. Place an order as the demo customer (login `customer@marketplace.dev` / `customer12345`), POST `/orders` with `{ items: [{ productId: <a seeded product id>, quantity: 2 }] }`.
   - Expected: 201 (stock check passes; `order.placed` published).
3. Confirm decrement: re-fetch `GET /products` (after flushing the gateway cache: `docker exec mono-repo-redis-marketplace-1 redis-cli flushall`) → that product's `stock` dropped by 2. Or check directly: `docker exec mono-repo-postgres-inventory-1 psql -U inventory -d inventory -tAc "select quantity from stock where product_id='<id>';"`.

- [ ] **Step 3: Tag plan completion**

```bash
git status   # clean
git commit --allow-empty -m "chore: plan 2 complete — inventory-api + stock provisioning"
```

---

## Spec coverage (plan 2 scope)

| Spec item | Task |
|---|---|
| inventory-api: Go, sqlc + pgx, golang-migrate, port 4001, own Postgres | 1–9 |
| Stock per product, rows carry `store_id` | 3 |
| REST: get stock by product id | 5 |
| REST: upsert stock (gateway-called) | 6, 10 |
| Consumes `order.placed` → decrements stock | 7 |
| Sync stock check before order (already in marketplace-api via `getStock`) | (plan 1) |
| Gateway-driven stock provisioning (decision: realistic upsert) | 10, 11 |
| Dockerfile per service + compose entry | 9 |
| Service README + root status | 12 |
| Cross-service browse-and-order flow | 13 |
| Deferred: redis-inventory caching (YAGNI for a PK lookup); stock reservations | — |

## Decisions

- **PK = `product_id`** (not composite with store_id): a product belongs to one store and the gateway looks up by product id. `store_id` is a carried, indexed column.
- **Gateway-driven upsert** (user-chosen): marketplace-api provisions stock on product create + seed; inventory-api stays a pure stock store. Cross-service calls are best-effort.
- **net/http 1.22 ServeMux** (no chi), **sqlc committed** (no codegen in Docker build), **embedded golang-migrate** (runs at startup), **compose Postgres for tests** (no testcontainers) — minimal deps for a demo.
- **redis-inventory deferred**: a single-row PK lookup doesn't need a cache; adding one is YAGNI at this scope.
