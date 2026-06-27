import bcrypt from 'bcryptjs';
import { prisma } from '../src/db.js';
import { signToken } from '../src/auth/jwt.js';

export async function resetDb() {
  await prisma.review.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.store.deleteMany();
}

export async function createAdmin() {
  const user = await prisma.user.create({
    data: {
      email: 'admin@test.dev',
      name: 'Admin',
      role: 'ADMIN',
      passwordHash: await bcrypt.hash('admin12345', 10),
    },
  });
  return { user, token: signToken({ sub: user.id, role: 'ADMIN', storeId: null }) };
}

export async function createStoreWithOwner(slug: string) {
  const store = await prisma.store.create({ data: { name: `Store ${slug}`, slug } });
  const owner = await prisma.user.create({
    data: {
      email: `owner@${slug}.dev`,
      name: `Owner ${slug}`,
      role: 'STORE_OWNER',
      storeId: store.id,
      passwordHash: await bcrypt.hash('owner12345', 10),
    },
  });
  return { store, owner, token: signToken({ sub: owner.id, role: 'STORE_OWNER', storeId: store.id }) };
}

let customerCount = 0;
export async function createCustomer() {
  customerCount++;
  const user = await prisma.user.create({
    data: {
      email: `customer${customerCount}@test.dev`,
      name: 'Customer',
      role: 'CUSTOMER',
      passwordHash: await bcrypt.hash('customer12345', 10),
    },
  });
  return { user, token: signToken({ sub: user.id, role: 'CUSTOMER', storeId: null }) };
}
