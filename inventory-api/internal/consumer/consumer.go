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
	exchange       = "marketplace"
	prefetch       = 10
	rkPlaced       = "order.placed"
	rkCancelled    = "order.cancelled"
	queuePlaced    = "inventory.order.placed"
	queueCancelled = "inventory.order.cancelled"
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

// RevertOrder increments stock for each item — the mirror of ApplyOrder, run
// when an order is cancelled. Unknown products are skipped, same as ApplyOrder.
func (c *Consumer) RevertOrder(ctx context.Context, ev OrderPlaced) error {
	for _, item := range ev.Items {
		var pid pgtype.UUID
		if err := pid.Scan(item.ProductID); err != nil {
			slog.Warn("invalid productId, skipping", "productId", item.ProductID)
			continue
		}
		_, err := c.q.IncrementStock(ctx, db.IncrementStockParams{ProductID: pid, Quantity: item.Quantity})
		if errors.Is(err, pgx.ErrNoRows) {
			slog.Warn("no stock row for product, skipping", "productId", item.ProductID)
			continue
		}
		if err != nil {
			return fmt.Errorf("increment %s: %w", item.ProductID, err)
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
		return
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
	if err := ch.Qos(prefetch, 0, false); err != nil {
		return fmt.Errorf("qos: %w", err)
	}
	placed, err := bindQueue(ch, queuePlaced, rkPlaced)
	if err != nil {
		return err
	}
	cancelled, err := bindQueue(ch, queueCancelled, rkCancelled)
	if err != nil {
		return err
	}
	connClose := conn.NotifyClose(make(chan *amqp.Error, 1))
	slog.Info("consumer ready", "queues", []string{queuePlaced, queueCancelled})

	for {
		select {
		case <-ctx.Done():
			return nil
		case e := <-connClose:
			if e != nil {
				return fmt.Errorf("conn closed: %w", e)
			}
			return fmt.Errorf("conn closed")
		case msg, ok := <-placed:
			if !ok {
				return fmt.Errorf("delivery channel closed")
			}
			c.process(ctx, msg, c.ApplyOrder)
		case msg, ok := <-cancelled:
			if !ok {
				return fmt.Errorf("delivery channel closed")
			}
			c.process(ctx, msg, c.RevertOrder)
		}
	}
}

// bindQueue declares a durable queue, binds it to one routing key, and starts
// consuming (manual ack). Returns the delivery channel.
func bindQueue(ch *amqp.Channel, queue, key string) (<-chan amqp.Delivery, error) {
	q, err := ch.QueueDeclare(queue, true, false, false, false, nil)
	if err != nil {
		return nil, fmt.Errorf("queue %s: %w", queue, err)
	}
	if err := ch.QueueBind(q.Name, key, exchange, false, nil); err != nil {
		return nil, fmt.Errorf("bind %s: %w", queue, err)
	}
	msgs, err := ch.Consume(q.Name, "", false, false, false, false, nil)
	if err != nil {
		return nil, fmt.Errorf("consume %s: %w", queue, err)
	}
	return msgs, nil
}

// process decodes one delivery and applies the handler, ack/nack-ing to match
// the existing order.placed semantics (ack malformed; nack on handler error).
func (c *Consumer) process(ctx context.Context, msg amqp.Delivery, apply func(context.Context, OrderPlaced) error) {
	var ev OrderPlaced
	if err := json.Unmarshal(msg.Body, &ev); err != nil {
		slog.Warn("malformed message discarded", "err", err)
		_ = msg.Ack(false)
		return
	}
	if err := apply(ctx, ev); err != nil {
		slog.Error("apply failed; nack", "err", err)
		_ = msg.Nack(false, false)
		return
	}
	_ = msg.Ack(false)
}
