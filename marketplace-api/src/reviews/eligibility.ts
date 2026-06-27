import { prisma } from '../db.js';

/**
 * A customer may review a product iff they have a non-cancelled order
 * containing it. Authoritative and synchronous — queries the gateway's own
 * Order/OrderItem tables, no cross-service read.
 */
export async function hasPurchased(userId: string, productId: string): Promise<boolean> {
  const item = await prisma.orderItem.findFirst({
    where: { productId, order: { userId, status: { not: 'CANCELLED' } } },
    select: { id: true },
  });
  return item !== null;
}
