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
