import amqplib from 'amqplib';
import type { ConfirmChannel } from 'amqplib';
import { config } from '../config.js';

const EXCHANGE = 'marketplace';

// amqplib.connect resolves to a ChannelModel (which owns .close()); derive the
// type from the function so we track whatever the installed version returns.
type AmqpConnection = Awaited<ReturnType<typeof amqplib.connect>>;

let channelPromise: Promise<ConfirmChannel> | null = null;
let connection: AmqpConnection | null = null;

function getChannel(): Promise<ConfirmChannel> {
  if (!channelPromise) {
    channelPromise = (async () => {
      const conn = await amqplib.connect(config.rabbitUrl);
      connection = conn;
      // Prevent an unhandled 'error' from crashing the process, and drop the
      // cached channel on any close so the next publish reconnects cleanly.
      conn.on('error', () => {});
      conn.on('close', () => {
        channelPromise = null;
        connection = null;
      });
      const ch = await conn.createConfirmChannel();
      ch.on('error', () => {});
      ch.on('close', () => {
        channelPromise = null;
      });
      await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
      return ch;
    })().catch((err) => {
      channelPromise = null;
      connection = null;
      throw err;
    });
  }
  return channelPromise;
}

export type OrderEvent = {
  orderId: string;
  userId: string;
  items: { productId: string; storeId: string; quantity: number; unitPrice: number }[];
};

// Placement and cancellation carry the same payload shape; consumers reuse one struct.
export type OrderPlacedEvent = OrderEvent;
export type OrderCancelledEvent = OrderEvent;

async function publish(routingKey: string, event: OrderEvent): Promise<void> {
  const ch = await getChannel();
  await new Promise<void>((resolve, reject) => {
    ch.publish(
      EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(event)),
      { persistent: true },
      (err) => (err ? reject(err) : resolve()),
    );
  });
}

/**
 * Throws if the broker is unreachable. The order route awaits this after the
 * DB write, so a broker outage surfaces as a 500 on an already-committed
 * order — accepted for v1 (no outbox/retry).
 */
export async function publishOrderPlaced(event: OrderPlacedEvent): Promise<void> {
  await publish('order.placed', event);
}

/**
 * Mirror of publishOrderPlaced for cancellations. Same v1 contract: awaited
 * after the status flip is committed, so a broker outage surfaces as a 500.
 */
export async function publishOrderCancelled(event: OrderCancelledEvent): Promise<void> {
  await publish('order.cancelled', event);
}

/**
 * Close the broker connection for graceful shutdown. Safe to call when never
 * connected and safe to call twice.
 */
export async function closePublisher(): Promise<void> {
  const conn = connection;
  connection = null;
  channelPromise = null;
  if (conn) {
    try {
      await conn.close();
    } catch {
      // already closing/closed — ignore
    }
  }
}
