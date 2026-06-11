import amqplib from 'amqplib';
import type { Channel } from 'amqplib';
import { config } from '../config.js';

const EXCHANGE = 'marketplace';

let channelPromise: Promise<Channel> | null = null;

function getChannel(): Promise<Channel> {
  if (!channelPromise) {
    channelPromise = (async () => {
      const conn = await amqplib.connect(config.rabbitUrl);
      const ch = await conn.createChannel();
      await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
      return ch;
    })().catch((err) => {
      channelPromise = null;
      throw err;
    });
  }
  return channelPromise;
}

export type OrderPlacedEvent = {
  orderId: string;
  userId: string;
  items: { productId: string; storeId: string; quantity: number; unitPrice: number }[];
};

/**
 * Throws if the broker is unreachable. The order route awaits this after the
 * DB write, so a broker outage surfaces as a 500 on an already-committed
 * order — accepted for v1 (no outbox/retry).
 */
export async function publishOrderPlaced(event: OrderPlacedEvent): Promise<void> {
  const ch = await getChannel();
  ch.publish(EXCHANGE, 'order.placed', Buffer.from(JSON.stringify(event)), {
    persistent: true,
  });
}
