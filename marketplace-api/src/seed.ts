import bcrypt from 'bcryptjs';
import { prisma } from './db.js';
import { upsertStock } from './clients/inventory.js';
import { upsertPrice } from './clients/pricing.js';
import { publishOrderPlaced, closePublisher } from './events/publisher.js';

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
  await prisma.user.create({
    data: {
      email: 'demo2@marketplace.dev',
      name: 'Demo Customer Two',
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

  // Demo purchases: publish a few order.placed events so recommendation-api,
  // inventory-api, and pricing-api all have activity out of the box. Best-effort.
  const productByName = new Map(seededProducts.map((p) => [p.name, p]));
  const demoCustomer = await prisma.user.findUnique({ where: { email: 'customer@marketplace.dev' } });
  const demoBuys: Array<[string, number]> = [
    ['Ceramic Mug', 2], ['Coffee Beans 1kg', 1], ['Cordless Drill', 1], ['Screwdriver Set', 3],
  ];
  let published1 = 0;
  if (demoCustomer) {
    for (const [name, qty] of demoBuys) {
      const p = productByName.get(name);
      if (!p) continue;
      const price = PRICE_BY_NAME[name] ?? 9.99;
      try {
        await publishOrderPlaced({
          orderId: `seed-${published1}`,
          userId: demoCustomer.id,
          items: [{ productId: p.id, storeId: p.storeId, quantity: qty, unitPrice: price }],
        });
        published1++;
      } catch {
        /* broker down — best-effort */
      }
    }
  }

  // Second demo customer buys products the first customer hasn't purchased,
  // so those products become recommendations for customer@marketplace.dev.
  const demo2Customer = await prisma.user.findUnique({ where: { email: 'demo2@marketplace.dev' } });
  const demo2Buys: Array<[string, number]> = [
    ['French Press', 2], ['Tape Measure', 3],
  ];
  let published2 = 0;
  if (demo2Customer) {
    for (const [name, qty] of demo2Buys) {
      const p = productByName.get(name);
      if (!p) continue;
      const price = PRICE_BY_NAME[name] ?? 9.99;
      try {
        await publishOrderPlaced({
          orderId: `seed2-${published2}`,
          userId: demo2Customer.id,
          items: [{ productId: p.id, storeId: p.storeId, quantity: qty, unitPrice: price }],
        });
        published2++;
      } catch {
        /* broker down — best-effort */
      }
    }
  }

  await closePublisher();
  console.log(`Published ${published1} demo purchase events for customer@marketplace.dev`);
  console.log(`Published ${published2} demo purchase events for demo2@marketplace.dev`);

  console.log('Seeded: 1 admin, 2 store owners, 2 customers, 2 stores, 6 products');
  console.log('Logins (password): admin@marketplace.dev (admin12345),');
  console.log('owner@acme.dev / owner@bolt.dev (owner12345),');
  console.log('customer@marketplace.dev / demo2@marketplace.dev (customer12345)');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
