// src/models/cart.model.ts
import mongoose, { Document, Schema, Model, Types } from "mongoose";
import Product, { IProduct } from "./product.model";

export interface ICartItem {
    _id?: mongoose.Types.ObjectId;
  product: mongoose.Types.ObjectId;
  variant: mongoose.Types.ObjectId;
  quantity: number;
  price: number; // price captured at the time of adding (effectivePrice)
  promotionApplied?: string;
  addedAt: Date;
}

export interface ICart extends Document {
  user?: mongoose.Types.ObjectId;
  sessionId?: string;
  items: ICartItem[];
  totalAmount: number;
  discount?: number;
  couponCode?: string;
  currency: string;
  isActive: boolean;
  locked: boolean;
  createdAt?: Date;
  updatedAt?: Date;

  addItem(productId: mongoose.Types.ObjectId, variantId: mongoose.Types.ObjectId, quantity?: number): Promise<void>;
  updateQuantity(cartItemId: mongoose.Types.ObjectId, quantity: number): Promise<void>;
  removeItem(cartItemId: mongoose.Types.ObjectId): Promise<void>;
  bulkAdd(items: { productId: mongoose.Types.ObjectId; variantId: mongoose.Types.ObjectId; quantity?: number }[]): Promise<void>;
  clearCart(): Promise<void>;
  computeTotal(): number;
}

const CartItemSchema = new Schema<ICartItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: Schema.Types.ObjectId, required: true },
    quantity: { type: Number, required: true, min: 1, default: 1 },
    price: { type: Number, required: true, min: 0 },
    promotionApplied: { type: String, default: null },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const CartSchema = new Schema<ICart>(
  {
    user: { type: Schema.Types.ObjectId, ref: "User" },
    sessionId: { type: String, unique: true, sparse: true },
    items: { type: [CartItemSchema], default: [] },
    totalAmount: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    couponCode: { type: String },
    currency: { type: String, default: "INR" },
    isActive: { type: Boolean, default: true },
    locked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

/**
 * Compute total
 */
CartSchema.methods.computeTotal = function (): number {
  return this.items.reduce((acc: number, item: ICartItem) => acc + item.price * item.quantity, 0);
};

/**
 * Pre-save hook: ensure totalAmount is consistent before saving
 */
CartSchema.pre<ICart>("save", function (next) {
  try {
    this.totalAmount = this.computeTotal();
    next();
  } catch (err) {
    next(err as any);
  }
});

/**
 * Add item with transaction
 */
CartSchema.methods.addItem = async function (
  this: ICart,
  productId: mongoose.Types.ObjectId,
  variantId: mongoose.Types.ObjectId,
  quantity: number = 1
) {
  if (this.locked) throw new Error("Cart is locked after checkout");

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const product = await Product.findById(productId).session(session);
    if (!product) throw new Error("Product not found");

    const variant = product.variants.id(variantId);
    if (!variant) throw new Error("Variant not found");

    if (variant.stock < quantity) throw new Error("Insufficient stock");

    const price = (variant as any).effectivePrice ?? variant.price;
    const existingItem = this.items.find((i: ICartItem)=> i.variant.equals(variantId));

    if (existingItem) {
      if (variant.stock < existingItem.quantity + quantity) throw new Error("Insufficient stock for additional quantity");
      existingItem.quantity += quantity;
      existingItem.price = price;
      existingItem.addedAt = new Date();
    } else {
      this.items.push({
        product: productId,
        variant: variantId,
        quantity,
        price,
        promotionApplied: undefined,
        addedAt: new Date(),
      });
    }

    this.totalAmount = this.computeTotal();
    await this.save({ session });

    await session.commitTransaction();
    session.endSession();
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
};

/**
 * Update quantity with transaction
 */
CartSchema.methods.updateQuantity = async function (this:ICart, cartItemId: mongoose.Types.ObjectId, quantity: number) {
  if (this.locked) throw new Error("Cart is locked after checkout");

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const item = this.items.find(i=> i._id!.equals(cartItemId));
    if (!item) throw new Error("Cart item not found");

    if (quantity < 1) {
      this.items = this.items.filter(i=> !i._id!.equals(cartItemId));
    } else {
      const product = await Product.findById(item.product).session(session);
      if (!product) throw new Error("Product not found");

      const variant = product.variants.id(item.variant);
      if (!variant) throw new Error("Variant not found");

      if (variant.stock < quantity) throw new Error("Insufficient stock for requested quantity");

      item.quantity = quantity;
      item.price = (variant as any).effectivePrice ?? variant.price;
    }

    this.totalAmount = this.computeTotal();
    await this.save({ session });

    await session.commitTransaction();
    session.endSession();
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
};

/**
 * Remove item (no transaction needed, just cart update)
 */
CartSchema.methods.removeItem = async function (this:ICart, cartItemId: mongoose.Types.ObjectId) {
  if (this.locked) throw new Error("Cart is locked after checkout");

  this.items = this.items.filter((i : ICartItem & {_id?: Types.ObjectId}) => !i._id!.equals(cartItemId));
  this.totalAmount = this.computeTotal();
  await this.save();
};

/**
 * Bulk add items
 */
CartSchema.methods.bulkAdd = async function (
    this:ICart,
    items: { productId: mongoose.Types.ObjectId; variantId: mongoose.Types.ObjectId; quantity?: number }[]) {
  for (const it of items) {
    await (this as any).addItem(it.productId, it.variantId, it.quantity ?? 1);
  }
};

/**
 * Clear cart
 */
CartSchema.methods.clearCart = async function () {
  this.items = [];
  this.totalAmount = 0;
  await this.save();
};

/**
 * Indexes
 */
CartSchema.index({ user: 1, isActive: 1 });
CartSchema.index({ sessionId: 1, isActive: 1 });
CartSchema.index({ createdAt: 1 });

export const Cart: Model<ICart> = mongoose.models.Cart || mongoose.model<ICart>("Cart", CartSchema);
export default Cart;
