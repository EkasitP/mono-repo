import amqplib from 'amqplib';
import type { Channel } from 'amqplib';
import { config } from '../config.js';

const EXCHANGE = 'marketplace';

let channel: Channel | null = null;

async function getChannel(): Promise<Channel> {
  if (channel) return channel;
  const conn = await amqplib.connect(config.rabbitUrl);
  channel = await conn.createChannel();
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  return channel;
}

export type OrderPlacedEvent = {
  orderId: string;
  userId: string;
  items: { productId: string; storeId: string; quantity: number; unitPrice: number }[];
};

export async function publishOrderPlaced(event: OrderPlacedEvent): Promise<void> {
  const ch = await getChannel();
  ch.publish(EXCHANGE, 'order.placed', Buffer.from(JSON.stringify(event)), {
    persistent: true,
  });
}
