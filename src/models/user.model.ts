// src/models/user.model.ts
import mongoose, { Document, Schema, Model } from "mongoose";
import bcrypt from "bcrypt";

const SALT_ROUNDS = 10;
const RECENTLY_VIEWED_LIMIT = 20;

export type AuthProvider = "email" | "google";

export interface Address {
  label?: string;
  name?: string;
  street: string;
  city: string;
  state?: string;
  country: string;
  postalCode: string;
  phone?: string;
  isDefault?: boolean;
}

export interface RecentView {
  product: mongoose.Types.ObjectId;
  viewedAt: Date;
}

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  isVerified: boolean;
  authProvider: AuthProvider;
  authProviderId?: string;
  lastLogin?: Date;
  recentlyViewed: RecentView[];
  loyaltyPoints: number;
  reviews?: mongoose.Types.ObjectId[];
  isActive: boolean;
  profilePicture?: string;
  gender?: "male" | "female" | "other" | string;
  dob?: Date;
  addresses: Address[];
  orders?: mongoose.Types.ObjectId[];
  cart?: mongoose.Types.ObjectId;
  passwordChangedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
  preferredCurrency: string;

  comparePassword?(candidate: string): Promise<boolean>;
  addRecentView?(productId: mongoose.Types.ObjectId): Promise<void>;
}

const AddressSchema = new Schema<Address>(
  {
    label: String,
    name: String,
    street: { type: String, required: true },
    city: { type: String, required: true },
    state: String,
    country: { type: String, required: true },
    postalCode: { type: String, required: true },
    phone: String,
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const RecentViewSchema = new Schema<RecentView>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    viewedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true },
    password: String,
    phone: { type: String, unique: true, sparse: true },
    isVerified: { type: Boolean, default: false },
    authProvider: { type: String, enum: ["email", "google"], required: true },
    authProviderId: String,
    lastLogin: Date,
    recentlyViewed: { type: [RecentViewSchema], default: [] },
    loyaltyPoints: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    profilePicture: String,
    gender: { type: String, enum: ["male", "female", "other"], default: "other" },
    dob: Date,
    addresses: { type: [AddressSchema], default: [] },
    orders: [{ type: Schema.Types.ObjectId, ref: "Order" }],
    reviews: [{ type: Schema.Types.ObjectId, ref: "Review" }],
    cart: { type: Schema.Types.ObjectId, ref: "Cart" },
    passwordChangedAt: Date,
    preferredCurrency: { type: String, default: "INR" },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Hash password before saving
UserSchema.pre<IUser>("save", async function (next) {
  if (this.isModified("password") && this.password) {
    const salt = await bcrypt.genSalt(SALT_ROUNDS);
    this.password = await bcrypt.hash(this.password, salt);
    this.passwordChangedAt = new Date();
  }
  next();
});

// Instance Methods
UserSchema.methods.comparePassword = async function (candidate: string) {
  if (!this.password) return false;
  return bcrypt.compare(candidate, this.password);
};

UserSchema.methods.addRecentView = async function (productId: mongoose.Types.ObjectId) {
  this.recentlyViewed = (this.recentlyViewed || []).filter((r: RecentView) => !r.product.equals(productId));
  this.recentlyViewed.unshift({ product: productId, viewedAt: new Date() });
  if (this.recentlyViewed.length > RECENTLY_VIEWED_LIMIT) {
    this.recentlyViewed = this.recentlyViewed.slice(0, RECENTLY_VIEWED_LIMIT);
  }
  await this.save();
};

// Virtuals
UserSchema.virtual("defaultAddress").get(function () {
  return this.addresses?.find((addr: Address) => addr.isDefault) || null;
});

// Indexes
UserSchema.index({ isActive: 1 });

export const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>("User", UserSchema);
export default User;
