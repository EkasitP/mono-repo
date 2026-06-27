import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../src/db.js';
import { hasPurchased } from '../src/reviews/eligibility.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

async function orderFor(userId: string, product: { id: string; storeId: string }, status: string) {
  return prisma.order.create({
    data: {
      userId, status, total: '10.00',
      items: { create: [{ productId: product.id, storeId: product.storeId, quantity: 1, unitPrice: '10.00' }] },
    },
  });
}

beforeEach(async () => {
  await resetDb();
});

describe('hasPurchased', () => {
  it('is true when the user has a non-cancelled order with the product', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await orderFor(user.id, product, 'PLACED');
    expect(await hasPurchased(user.id, product.id)).toBe(true);
  });

  it('is false when no order exists', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    expect(await hasPurchased(user.id, product.id)).toBe(false);
  });

  it('is false when the only order is cancelled', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await orderFor(user.id, product, 'CANCELLED');
    expect(await hasPurchased(user.id, product.id)).toBe(false);
  });
});
