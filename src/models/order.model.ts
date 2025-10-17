import mongoose, { Document, Schema, Model } from "mongoose";
import { IUser } from "./user.model";
import { IVariant, Product } from "./product.model";
import { ICart } from "./cart.model";

// --- Subdocuments & Types ---
export interface IOrderItem {
  product: mongoose.Types.ObjectId;
  variant: mongoose.Types.ObjectId;
  productName: string;
  variantName: string;
  quantity: number;
  price: number; // price per unit at purchase
}

export interface IAddressSnapshot {
  name: string;
  street: string;
  city: string;
  state?: string;
  country: string;
  postalCode: string;
  phone?: string;
}

export type OrderStatus =
  | "pending"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";

// --- Main Interfaces ---
export interface IOrder extends Document {
  orderId: string;
  user: mongoose.Types.ObjectId | IUser;
  items: IOrderItem[];
  shippingAddress: IAddressSnapshot;
  billingAddress?: IAddressSnapshot;
  paymentDetails?: mongoose.Types.ObjectId; // ref to Payment
  subtotal: number;
  shippingFee: number;
  taxes: number;
  totalAmount: number;
  status: OrderStatus;
  trackingNumber?: string;
  notes?: string;
  currency: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IOrderModel extends Model<IOrder> {
  createFromCart(
    cart: ICart,
    shippingAddress: IAddressSnapshot,
    options: {
      billingAddress?: IAddressSnapshot;
      shippingFee?: number;
      taxes?: number;
      paymentDetails?: mongoose.Types.ObjectId;
    }
  ): Promise<IOrder>;
}

// --- Schemas ---
const OrderItemSchema = new Schema<IOrderItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: Schema.Types.ObjectId, required: true },
    productName: { type: String, required: true },
    variantName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const AddressSnapshotSchema = new Schema<IAddressSnapshot>(
  {
    name: { type: String, required: true },
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: String,
    country: { type: String, required: true },
    postalCode: { type: String, required: true },
    phone: String,
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder, IOrderModel>(
  {
    orderId: { type: String, unique: true, required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    items: { type: [OrderItemSchema], required: true },
    shippingAddress: { type: AddressSnapshotSchema, required: true },
    billingAddress: AddressSnapshotSchema,
    paymentDetails: { type: Schema.Types.ObjectId, ref: "Payment" },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, default: 0, min: 0 },
    taxes: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "processing", "shipped", "delivered", "cancelled", "refunded"],
      default: "pending",
    },
    trackingNumber: String,
    notes: String,
    currency: { type: String, default: "INR" },
  },
  { timestamps: true }
);

// --- Hooks ---
OrderSchema.pre<IOrder>("validate", function (next) {
  if (!this.orderId) {
    const date = new Date();
    const yyyymmdd = date.toISOString().split("T")[0].replace(/-/g, "");
    const random = Math.random().toString(36).substring(2, 7).toUpperCase();
    this.orderId = `ORD-${yyyymmdd}-${random}`;
  }
  next();
});

// --- Statics ---
OrderSchema.statics.createFromCart = async function (
  cart: ICart,
  shippingAddress: IAddressSnapshot,
  options: {
    billingAddress?: IAddressSnapshot;
    shippingFee?: number;
    taxes?: number;
    paymentDetails?: mongoose.Types.ObjectId;
  }
): Promise<IOrder> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const orderItems: IOrderItem[] = [];
    let subtotal = 0;

    for (const item of cart.items) {
      // Atomic stock deduction
      const productUpdate = await Product.findOneAndUpdate(
        {
          _id: item.product,
          "variants._id": item.variant,
          "variants.stock": { $gte: item.quantity },
        },
        { $inc: { "variants.$.stock": -item.quantity, soldCount: item.quantity } },
        { new: true, session }
      );

      if (!productUpdate) {
        throw new Error(`Insufficient stock for a product in your cart.`);
      }

      const variant = productUpdate.variants.id(
        item.variant
    )as IVariant | null;
      if (!variant) {
        throw new Error(`Product variant not found for a product in your cart.`);
      }
      subtotal += item.price * item.quantity;

      orderItems.push({
        product: productUpdate._id as mongoose.Types.ObjectId,
        variant: variant!._id as mongoose.Types.ObjectId,
        productName: productUpdate.name,
        variantName: variant!.variantName,
        quantity: item.quantity,
        price: item.price,
      });
    }

    const discount = cart.discount ?? 0;
    const shippingFee = options?.shippingFee ?? 0;
    const taxes = options?.taxes ?? 0;
    const totalAmount = subtotal + shippingFee + taxes - discount;

    const [order] = await this.create(
      [
        {
          user: cart.user,
          items: orderItems,
          shippingAddress,
          billingAddress: options?.billingAddress,
          paymentDetails: options?.paymentDetails,
          subtotal,
          shippingFee,
          taxes,
          totalAmount,
          currency: cart.currency,
        },
      ],
      { session }
    );

    // Lock and clear the cart
    await mongoose.model("Cart").updateOne(
      { _id: cart._id },
      { $set: { isActive: false, locked: true, items: [] } },
      { session }
    );
    
    await session.commitTransaction();
    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

// --- Indexes ---
OrderSchema.index({ user: 1, createdAt: -1 });
OrderSchema.index({ orderId: 1 });
OrderSchema.index({ status: 1 });
export const Order =
  (mongoose.models.Order as IOrderModel) || mongoose.model<IOrder, IOrderModel>("Order", OrderSchema);

export default Order;
