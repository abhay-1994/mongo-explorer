import { Controller, Get, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Customer, Order, ORDER_STATUSES, type OrderStatus, Product } from './schemas.js';

const isOrderStatus = (value: unknown): value is OrderStatus => ORDER_STATUSES.includes(value as OrderStatus);

/** A deliberately small API: the example is about the explorer, not about the shop. */
@Controller()
export class ShopController {
  constructor(
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
  ) {}

  @Get()
  index() {
    return {
      name: 'Mongo Explorer example API',
      explorer: '/mongo-explorer',
      endpoints: ['/products', '/customers', '/orders'],
    };
  }

  @Get('products')
  listProducts(@Query('category') category?: string) {
    return this.products.find(category ? { category } : {}).sort({ name: 1 }).limit(50).lean();
  }

  @Get('customers')
  listCustomers() {
    return this.customers.find().select('-passwordHash').sort({ name: 1 }).limit(50).lean();
  }

  @Get('orders')
  listOrders(@Query('status') status?: string) {
    return this.orders.find(isOrderStatus(status) ? { status } : {}).sort({ placedAt: -1 }).limit(50).lean();
  }
}
