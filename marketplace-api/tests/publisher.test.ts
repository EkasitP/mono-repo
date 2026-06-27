import { describe, it, expect, vi, beforeEach } from 'vitest';

const { publish, assertExchange, connect } = vi.hoisted(() => ({
  publish: vi.fn((_e, _r, _b, _o, cb) => {
    cb?.(null);
    return true;
  }),
  assertExchange: vi.fn(),
  connect: vi.fn(),
}));

vi.mock('amqplib', () => ({
  default: { connect },
}));

import { publishOrderPlaced, publishOrderCancelled } from '../src/events/publisher.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('publishOrderPlaced', () => {
  it('rejects when broker is unreachable and resets for retry', async () => {
    connect.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      publishOrderPlaced({ orderId: 'o0', userId: 'u0', items: [] }),
    ).rejects.toThrow('ECONNREFUSED');
  });

  it('publishes to marketplace exchange with order.placed routing key', async () => {
    const channel = { on: vi.fn(), assertExchange, publish };
    connect.mockResolvedValue({
      on: vi.fn(),
      createChannel: vi.fn().mockResolvedValue(channel),
      createConfirmChannel: vi.fn().mockResolvedValue(channel),
    });
    const event = {
      orderId: 'o1',
      userId: 'u1',
      items: [{ productId: 'p1', storeId: 's1', quantity: 2, unitPrice: 9.99 }],
    };
    await publishOrderPlaced(event);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(assertExchange).toHaveBeenCalledWith('marketplace', 'topic', { durable: true });
    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, buffer, opts] = publish.mock.calls[0];
    expect(exchange).toBe('marketplace');
    expect(routingKey).toBe('order.placed');
    expect(JSON.parse(buffer.toString())).toEqual(event);
    expect(opts).toEqual({ persistent: true });
  });
});

describe('publishOrderCancelled', () => {
  it('publishes to marketplace exchange with order.cancelled routing key', async () => {
    const channel = { on: vi.fn(), assertExchange, publish };
    connect.mockResolvedValue({
      on: vi.fn(),
      createChannel: vi.fn().mockResolvedValue(channel),
      createConfirmChannel: vi.fn().mockResolvedValue(channel),
    });
    const event = {
      orderId: 'o1',
      userId: 'u1',
      items: [{ productId: 'p1', storeId: 's1', quantity: 2, unitPrice: 9.99 }],
    };
    await publishOrderCancelled(event);

    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, buffer, opts] = publish.mock.calls[0];
    expect(exchange).toBe('marketplace');
    expect(routingKey).toBe('order.cancelled');
    expect(JSON.parse(buffer.toString())).toEqual(event);
    expect(opts).toEqual({ persistent: true });
  });
});
