import bcrypt from 'bcryptjs';
import { prisma } from './db.js';
import { upsertStock } from './clients/inventory.js';
import { upsertPrice } from './clients/pricing.js';

async function main() {
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.store.deleteMany();

  const hash = (pw: string) => bcrypt.hash(pw, 10);

  await prisma.user.create({
    data: {
      email: 'admin@marketplace.dev',
      name: 'Platform Admin',
      role: 'ADMIN',
      passwordHash: await hash('admin12345'),
    },
  });

  const acme = await prisma.store.create({
    data: { name: 'Acme Goods', slug: 'acme', description: 'General goods' },
  });
  const bolt = await prisma.store.create({
    data: { name: 'Bolt Supplies', slug: 'bolt', description: 'Hardware and tools' },
  });

  await prisma.user.create({
    data: {
      email: 'owner@acme.dev',
      name: 'Acme Owner',
      role: 'STORE_OWNER',
      storeId: acme.id,
      passwordHash: await hash('owner12345'),
    },
  });
  await prisma.user.create({
    data: {
      email: 'owner@bolt.dev',
      name: 'Bolt Owner',
      role: 'STORE_OWNER',
      storeId: bolt.id,
      passwordHash: await hash('owner12345'),
    },
  });
  await prisma.user.create({
    data: {
      email: 'customer@marketplace.dev',
      name: 'Demo Customer',
      role: 'CUSTOMER',
      passwordHash: await hash('customer12345'),
    },
  });

  await prisma.product.createMany({
    data: [
      { storeId: acme.id, name: 'Coffee Beans 1kg', description: 'Dark roast' },
      { storeId: acme.id, name: 'Ceramic Mug', description: '350ml' },
      { storeId: acme.id, name: 'French Press', description: '1L glass' },
      { storeId: bolt.id, name: 'Cordless Drill', description: '18V' },
      { storeId: bolt.id, name: 'Screwdriver Set', description: '12 pieces' },
      { storeId: bolt.id, name: 'Tape Measure', description: '5m' },
    ],
  });

  const STOCK_BY_NAME: Record<string, number> = {
    'Coffee Beans 1kg': 50, 'Ceramic Mug': 200, 'French Press': 30,
    'Cordless Drill': 15, 'Screwdriver Set': 80, 'Tape Measure': 120,
  };
  const PRICE_BY_NAME: Record<string, number> = {
    'Coffee Beans 1kg': 12.50, 'Ceramic Mug': 8.00, 'French Press': 24.99,
    'Cordless Drill': 89.00, 'Screwdriver Set': 19.99, 'Tape Measure': 6.50,
  };
  const seededProducts = await prisma.product.findMany({ select: { id: true, storeId: true, name: true } });
  let stockProvisioned = 0, priceProvisioned = 0;
  for (const p of seededProducts) {
    if (await upsertStock(p.id, p.storeId, STOCK_BY_NAME[p.name] ?? 100)) stockProvisioned++;
    if (await upsertPrice(p.id, p.storeId, PRICE_BY_NAME[p.name] ?? 9.99)) priceProvisioned++;
  }
  console.log(`Provisioned stock for ${stockProvisioned}/${seededProducts.length}, prices for ${priceProvisioned}/${seededProducts.length} in specialist services`);

  console.log('Seeded: 1 admin, 2 store owners, 1 customer, 2 stores, 6 products');
  console.log('Logins (password): admin@marketplace.dev (admin12345),');
  console.log('owner@acme.dev / owner@bolt.dev (owner12345), customer@marketplace.dev (customer12345)');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
