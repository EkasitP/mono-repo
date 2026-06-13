package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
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
