import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../src/db.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

beforeEach(async () => {
  await resetDb();
});

describe('Review model', () => {
  it('enforces one review per (user, product)', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 5, body: 'great' } });
    await expect(
      prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 4, body: 'again' } }),
    ).rejects.toThrow();
  });

  it('rejects a rating outside 1..5 via the check constraint', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await expect(
      prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 6, body: 'too high' } }),
    ).rejects.toThrow();
  });
});
