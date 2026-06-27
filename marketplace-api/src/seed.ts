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
  const thread = await prisma.store.create({
    data: { name: 'Thread & Co', slug: 'thread', description: 'Apparel and clothing' },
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
      email: 'owner@thread.dev',
      name: 'Thread Owner',
      role: 'STORE_OWNER',
      storeId: thread.id,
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

  // Catalog of [name, description, stock, price]. Stock/price maps are derived
  // from this single source so the product list scales without duplication.
  // The first entries per store are the originals the demo purchases reference.
  const acmeItems: Array<[string, string, number, number]> = [
    ['Coffee Beans 1kg', 'Dark roast', 50, 12.50],
    ['Ceramic Mug', '350ml', 200, 8.00],
    ['French Press', '1L glass', 30, 24.99],
    ['Espresso Grinder', 'Conical burr', 25, 49.99],
    ['Pour Over Kettle', 'Gooseneck 1L', 40, 34.50],
    ['Reusable Filter', 'Stainless mesh', 150, 9.99],
    ['Milk Frother', 'Handheld', 90, 14.99],
    ['Travel Tumbler', '500ml insulated', 110, 18.00],
    ['Tea Sampler', '12 blends', 70, 21.50],
    ['Cold Brew Maker', '1.5L', 35, 27.99],
    ['Coffee Scale', '0.1g precision', 45, 29.00],
    ['Bamboo Serving Tray', '40cm', 60, 16.50],
    ['Glass Carafe', '1L', 55, 13.00],
    ['Sugar Canister', 'Airtight', 130, 7.50],
    ['Espresso Cups Set', '4 pieces', 80, 22.00],
    ['Drip Coffee Maker', '12 cup', 28, 39.99],
    ['Whole Bean Sampler', '4x250g', 65, 32.00],
    ['Latte Art Pen', 'Stainless', 95, 6.99],
    ['Espresso Knock Box', 'Bar height', 50, 17.50],
    ['Tea Infuser', 'Silicone', 140, 5.50],
    ['Stovetop Moka Pot', '6 cup', 42, 26.00],
    ['Coffee Storage Jar', 'Vacuum 1L', 75, 19.50],
    ['Frothing Pitcher', '600ml', 85, 11.00],
    ['Single Origin Pack', 'Ethiopia 500g', 48, 23.00],
    ['Mug Warmer', 'USB', 100, 15.99],
  ];
  const boltItems: Array<[string, string, number, number]> = [
    ['Cordless Drill', '18V', 15, 89.00],
    ['Screwdriver Set', '12 pieces', 80, 19.99],
    ['Tape Measure', '5m', 120, 6.50],
    ['Claw Hammer', '16oz', 90, 12.00],
    ['Adjustable Wrench', '10in', 70, 14.50],
    ['Socket Set', '40 piece', 35, 45.00],
    ['Utility Knife', 'Retractable', 160, 5.99],
    ['Spirit Level', '60cm', 55, 17.00],
    ['Allen Key Set', '9 piece', 110, 8.50],
    ['Pliers Set', '3 piece', 65, 22.50],
    ['Stud Finder', 'Digital', 40, 24.99],
    ['Drill Bit Set', '50 piece', 50, 27.00],
    ['Work Gloves', 'Leather L', 140, 9.00],
    ['Safety Glasses', 'Anti-fog', 130, 6.00],
    ['Cordless Sander', '18V', 20, 69.00],
    ['Caulking Gun', 'Heavy duty', 75, 11.50],
    ['Measuring Square', '30cm', 85, 10.00],
    ['Wire Stripper', 'Self-adjusting', 60, 16.50],
    ['Tool Bag', '16in canvas', 45, 29.99],
    ['Putty Knife Set', '4 piece', 95, 13.50],
    ['Cordless Impact Driver', '18V', 18, 99.00],
    ['Magnetic Parts Tray', 'Round 15cm', 120, 7.00],
    ['Hex Bolt Assortment', '200 piece', 80, 18.00],
    ['Clamp Set', '4 piece', 50, 21.00],
    ['LED Headlamp', 'Rechargeable', 100, 19.99],
  ];
  const threadItems: Array<[string, string, number, number]> = [
    ['Classic T-Shirt', 'Cotton crew neck', 300, 14.99],
    ['V-Neck T-Shirt', 'Soft cotton', 280, 15.99],
    ['Oxford Shirt', 'Long sleeve button-down', 120, 39.99],
    ['Flannel Shirt', 'Brushed cotton check', 90, 44.50],
    ['Polo Shirt', 'Pique knit', 160, 29.99],
    ['Linen Shirt', 'Short sleeve', 100, 49.00],
    ['Denim Shirt', 'Washed indigo', 85, 54.99],
    ['Hooded Sweatshirt', 'Fleece-lined', 140, 49.99],
    ['Crewneck Sweater', 'Merino wool', 70, 64.99],
    ['Chino Pants', 'Slim fit', 130, 44.99],
    ['Cargo Pants', '6-pocket', 95, 49.99],
    ['Slim Jeans', 'Stretch denim', 150, 59.99],
    ['Straight Jeans', 'Classic fit', 140, 57.99],
    ['Jogger Pants', 'Tapered fleece', 180, 34.99],
    ['Chino Shorts', '9in inseam', 120, 29.99],
    ['Athletic Shorts', 'Quick-dry', 200, 24.99],
    ['Bomber Jacket', 'Lightweight', 60, 89.99],
    ['Denim Jacket', 'Trucker style', 75, 79.99],
    ['Puffer Vest', 'Insulated', 80, 69.99],
    ['Crew Socks 3-Pack', 'Cushioned cotton', 400, 12.99],
    ['No-Show Socks 6-Pack', 'Breathable', 350, 14.99],
    ['Leather Belt', 'Full grain', 110, 34.99],
    ['Knit Beanie', 'Ribbed', 220, 16.99],
    ['Baseball Cap', 'Adjustable', 240, 19.99],
    ['Boxer Briefs 3-Pack', 'Stretch cotton', 300, 22.99],
  ];
  const catalog = [
    ...acmeItems.map(([name, description, stock, price]) => ({ storeId: acme.id, name, description, stock, price })),
    ...boltItems.map(([name, description, stock, price]) => ({ storeId: bolt.id, name, description, stock, price })),
    ...threadItems.map(([name, description, stock, price]) => ({ storeId: thread.id, name, description, stock, price })),
  ];

  await prisma.product.createMany({
    data: catalog.map(({ storeId, name, description }) => ({ storeId, name, description })),
  });

  const STOCK_BY_NAME: Record<string, number> = Object.fromEntries(catalog.map((c) => [c.name, c.stock]));
  const PRICE_BY_NAME: Record<string, number> = Object.fromEntries(catalog.map((c) => [c.name, c.price]));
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

  console.log(`Seeded: 1 admin, 3 store owners, 2 customers, 3 stores, ${catalog.length} products`);
  console.log('Logins (password): admin@marketplace.dev (admin12345),');
  console.log('owner@acme.dev / owner@bolt.dev / owner@thread.dev (owner12345),');
  console.log('customer@marketplace.dev / demo2@marketplace.dev (customer12345)');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
