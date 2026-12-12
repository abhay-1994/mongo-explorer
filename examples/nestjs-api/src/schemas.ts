import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, type Types } from 'mongoose';

@Schema({ _id: false })
export class Address {
  @Prop({ required: true })
  street!: string;

  @Prop({ required: true })
  city!: string;

  @Prop({ required: true })
  country!: string;
}
const AddressSchema = SchemaFactory.createForClass(Address);

@Schema({ timestamps: true })
export class Customer {
  @Prop({ required: true })
  name!: string;

  @Prop({ required: true, unique: true })
  email!: string;

  /** Hidden from Mongo Explorer through `redactFields` in main.ts. */
  @Prop({ required: true })
  passwordHash!: string;

  @Prop({ type: AddressSchema, required: true })
  address!: Address;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ default: 0 })
  loyaltyPoints!: number;

  @Prop({ default: false })
  newsletter!: boolean;

  @Prop({ type: Date, default: null })
  lastSeenAt!: Date | null;
}
export const CustomerSchema = SchemaFactory.createForClass(Customer);

@Schema({ timestamps: true })
export class Product {
  @Prop({ required: true, unique: true })
  sku!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  category!: string;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true })
  price!: Types.Decimal128;

  @Prop({ required: true })
  stock!: number;

  /** Stored as a 64-bit integer. */
  @Prop({ type: BigInt, required: true })
  barcode!: bigint;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  attributes!: Record<string, unknown>;

  @Prop({ default: true })
  active!: boolean;
}
export const ProductSchema = SchemaFactory.createForClass(Product);
ProductSchema.index({ category: 1, price: -1 });

export const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

@Schema({ _id: false })
export class OrderItem {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Product', required: true })
  product!: Types.ObjectId;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  quantity!: number;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true })
  unitPrice!: Types.Decimal128;
}
const OrderItemSchema = SchemaFactory.createForClass(OrderItem);

@Schema({ _id: false })
export class Shipping {
  @Prop({ required: true })
  carrier!: string;

  @Prop({ required: true })
  trackingNumber!: string;
}
const ShippingSchema = SchemaFactory.createForClass(Shipping);

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true, unique: true })
  number!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Customer', required: true })
  customer!: Types.ObjectId;

  @Prop({ type: [OrderItemSchema], required: true })
  items!: OrderItem[];

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true })
  total!: Types.Decimal128;

  @Prop({ type: String, required: true, enum: ORDER_STATUSES, index: true })
  status!: OrderStatus;

  @Prop({ required: true })
  placedAt!: Date;

  @Prop({ type: ShippingSchema, default: null })
  shipping!: Shipping | null;
}
export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ customer: 1, placedAt: -1 });
