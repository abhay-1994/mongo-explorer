import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, type Model, Types } from 'mongoose';
import { Customer, Order, ORDER_STATUSES, Product } from './schemas.js';

const FIRST_NAMES = ['Ada', 'Bruno', 'Chidi', 'Dana', 'Elif', 'Farid', 'Greta', 'Hiro', 'Ines', 'Jonas', 'Kavya', 'Liam', 'Mira', 'Nora', 'Omar', 'Priya'];
const LAST_NAMES = ['Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Silva', 'Novak', 'Haddad', 'Iyer', 'Keller', 'Santos', 'Winter', 'Yilmaz'];
const CITIES: Array<[city: string, country: string]> = [
  ['Oslo', 'NO'],
  ['Lima', 'PE'],
  ['Lyon', 'FR'],
  ['Pune', 'IN'],
  ['Porto', 'PT'],
  ['Osaka', 'JP'],
  ['Austin', 'US'],
  ['Accra', 'GH'],
];
const STREETS = ['Harbour Road', 'Mill Lane', 'Cedar Street', 'Station Avenue', 'Garden Row', 'Old Quay'];
const CUSTOMER_TAGS = ['vip', 'wholesale', 'newsletter', 'beta', 'returning'];
const CATALOG: Record<string, string[]> = {
  coffee: ['House Espresso', 'Decaf Blend', 'Single Origin Huila', 'Cold Brew Concentrate', 'Filter Roast'],
  tea: ['Sencha', 'Earl Grey', 'Masala Chai', 'Oolong', 'Peppermint'],
  equipment: ['Pour-over Kettle', 'Burr Grinder', 'French Press', 'Digital Scale', 'Milk Frother'],
  accessories: ['Paper Filters', 'Ceramic Mug', 'Travel Tumbler', 'Cleaning Tablets', 'Tamper'],
};
const COLORS = ['black', 'steel', 'sand', 'forest'];
const CARRIERS = ['PostNord', 'DHL', 'UPS'];

/** Small deterministic generator (mulberry32), so every seeded database holds the same data. */
function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (probability: number) => next() < probability,
  };
}

const money = (cents: number) => Types.Decimal128.fromString((cents / 100).toFixed(2));
const DAY = 24 * 60 * 60 * 1000;
// Fixed, so that seeded dates do not depend on when the seed runs.
const NOW = Date.UTC(2026, 10, 30);

/** Fills an empty database with a small shop: customers, products, orders and login sessions. */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if ((await this.customers.estimatedDocumentCount()) > 0) return;
    const random = createRandom(42);

    const customers = await this.customers.insertMany(
      Array.from({ length: 120 }, (_, i) => {
        const first = random.pick(FIRST_NAMES);
        const last = random.pick(LAST_NAMES);
        const [city, country] = random.pick(CITIES);
        return {
          name: `${first} ${last}`,
          email: `${first}.${last}.${i + 1}@example.com`.toLowerCase(),
          passwordHash: `$2b$12$${(i + 1).toString(36).padStart(4, '0')}exampleHashNotARealOne`,
          address: { street: `${random.int(1, 240)} ${random.pick(STREETS)}`, city, country },
          tags: CUSTOMER_TAGS.filter(() => random.chance(0.25)),
          loyaltyPoints: random.int(0, 5000),
          newsletter: random.chance(0.4),
          lastSeenAt: random.chance(0.85) ? new Date(NOW - random.int(0, 90) * DAY - random.int(0, DAY)) : null,
        };
      }),
    );

    const products = await this.products.insertMany(
      Object.entries(CATALOG).flatMap(([category, names], categoryIndex) =>
        names.map((name, i) => ({
          sku: `${category.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, '0')}`,
          name,
          category,
          price: money(random.int(450, 18900)),
          stock: random.int(0, 400),
          barcode: 8_700_000_000_000n + BigInt(categoryIndex * 1000 + i),
          attributes:
            category === 'equipment' || category === 'accessories'
              ? { color: random.pick(COLORS), weightKg: random.int(10, 240) / 100 }
              : { origin: random.pick(['Colombia', 'Ethiopia', 'Japan', 'India']), organic: random.chance(0.5) },
          active: random.chance(0.9),
        })),
      ),
    );

    await this.orders.insertMany(
      Array.from({ length: 600 }, (_, i) => {
        const items = Array.from({ length: random.int(1, 4) }, () => {
          const product = random.pick(products);
          return {
            product: product._id,
            name: product.name,
            quantity: random.int(1, 5),
            unitPrice: product.price,
          };
        });
        const totalCents = items.reduce(
          (sum, item) => sum + Math.round(Number(item.unitPrice.toString()) * 100) * item.quantity,
          0,
        );
        const status = random.pick(ORDER_STATUSES);
        const shipped = status === 'shipped' || status === 'delivered';
        return {
          number: `ORD-${String(i + 1).padStart(5, '0')}`,
          customer: random.pick(customers)._id,
          items,
          total: money(totalCents),
          status,
          placedAt: new Date(NOW - random.int(0, 365) * DAY - random.int(0, DAY)),
          shipping: shipped
            ? { carrier: random.pick(CARRIERS), trackingNumber: `TRK${random.int(100_000_000, 999_999_999)}` }
            : null,
        };
      }),
    );

    // Written with the driver directly: not every collection has a Mongoose model.
    // main.ts hides this one from Mongo Explorer.
    await this.connection.collection('sessions').insertMany(
      customers.slice(0, 20).map((customer, i) => ({
        customer: customer._id,
        token: `session-token-${i + 1}`,
        expiresAt: new Date(NOW + 30 * DAY),
      })),
    );

    this.logger.log(`Seeded ${customers.length} customers, ${products.length} products, 600 orders and 20 sessions`);
  }
}
