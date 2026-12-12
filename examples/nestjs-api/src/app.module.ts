import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema, Order, OrderSchema, Product, ProductSchema } from './schemas.js';
import { SeedService } from './seed.service.js';
import { ShopController } from './shop.controller.js';

// Matches docker-compose.yml.
const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/mongo_explorer_example';

@Module({
  imports: [
    MongooseModule.forRoot(MONGODB_URI),
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
      { name: Product.name, schema: ProductSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
  ],
  controllers: [ShopController],
  providers: [SeedService],
})
export class AppModule {}
