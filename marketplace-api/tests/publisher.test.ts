import { describe, it, expect, vi } from 'vitest';

const { publish, assertExchange } = vi.hoisted(() => ({
  publish: vi.fn(),
  assertExchange: vi.fn(),
}));

vi.mock('amqplib', () => ({
  default: {
    connect: vi.fn().mockResolvedValue({
      createChannel: vi.fn().mockResolvedValue({ assertExchange, publish }),
    }),
  },
}));

import { publishOrderPlaced } from '../src/events/publisher.js';

describe('publishOrderPlaced', () => {
  it('publishes to marketplace exchange with order.placed routing key', async () => {
    const event = {
      orderId: 'o1',
      userId: 'u1',
      items: [{ productId: 'p1', storeId: 's1', quantity: 2, unitPrice: 9.99 }],
    };
    await publishOrderPlaced(event);

    expect(assertExchange).toHaveBeenCalledWith('marketplace', 'topic', { durable: true });
    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, buffer, opts] = publish.mock.calls[0];
    expect(exchange).toBe('marketplace');
    expect(routingKey).toBe('order.placed');
    expect(JSON.parse(buffer.toString())).toEqual(event);
    expect(opts).toEqual({ persistent: true });
  });
});
