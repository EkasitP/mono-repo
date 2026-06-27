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

	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		OrderID: "o1", UserID: "u1",
		Items: []consumer.OrderItem{{ProductID: productA, StoreID: storeA, Quantity: 3}},
	}))
	got, err := q.GetStock(ctx, pid)
	require.NoError(t, err)
	assert.Equal(t, int32(2), got.Quantity)

	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		Items: []consumer.OrderItem{{ProductID: productA, StoreID: storeA, Quantity: 99}},
	}))
	got, err = q.GetStock(ctx, pid)
	require.NoError(t, err)
	assert.Equal(t, int32(0), got.Quantity)

	require.NoError(t, c.ApplyOrder(ctx, consumer.OrderPlaced{
		Items: []consumer.OrderItem{{ProductID: "00000000-0000-0000-0000-000000000000", StoreID: storeA, Quantity: 1}},
	}))
}

func TestRevertOrderIncrementsAndSkipsUnknown(t *testing.T) {
	_, err := testPool.Exec(context.Background(), "TRUNCATE stock")
	require.NoError(t, err)
	q := db.New(testPool)
	ctx := context.Background()

	var pid, sid pgtype.UUID
	require.NoError(t, pid.Scan(productA))
	require.NoError(t, sid.Scan(storeA))
	_, err = q.UpsertStock(ctx, db.UpsertStockParams{ProductID: pid, StoreID: sid, Quantity: 2})
	require.NoError(t, err)

	c := consumer.New("", q) // url unused for RevertOrder

	// Cancelling an order restocks the cancelled quantities.
	require.NoError(t, c.RevertOrder(ctx, consumer.OrderPlaced{
		OrderID: "o1", UserID: "u1",
		Items: []consumer.OrderItem{{ProductID: productA, StoreID: storeA, Quantity: 3}},
	}))
	got, err := q.GetStock(ctx, pid)
	require.NoError(t, err)
	assert.Equal(t, int32(5), got.Quantity)

	// Unknown product is skipped, not an error.
	require.NoError(t, c.RevertOrder(ctx, consumer.OrderPlaced{
		Items: []consumer.OrderItem{{ProductID: "00000000-0000-0000-0000-000000000000", StoreID: storeA, Quantity: 1}},
	}))
}
