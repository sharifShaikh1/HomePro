import mongoose, { Document, Schema, Model, Types } from "mongoose";
import slugify from "slugify";

/**
 * Interfaces
 */
export interface IVariant {
  _id?: mongoose.Types.ObjectId;
  variantName: string; 
  size: string;
  color: string;
  sku: string;
  stock: number;
  price: number;
  discount?: number;
  images?: string[];
  lowStockThreshold?: number;
  effectivePrice?: number; // virtual
}

export interface IProduct extends Document {
  name: string;
  variants: Types.DocumentArray<IVariant>;
  slug: string;
  description: string;
  categories?: mongoose.Types.ObjectId[]; // optional if Category model not ready
  gender: "men" | "women" | "children" | "unisex";
  images: string[];
  discount?: number;
  minPrice?: number;
  maxPrice?: number;
  ratings: number;
  reviews?: mongoose.Types.ObjectId[];
  isActive: boolean;
  isDeleted: boolean;
  soldCount?: number;
  brand?: string;
  tags?: string[];
  material?: string;
  careInstructions?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string[];
  createdAt?: Date;
  updatedAt?: Date;

  totalStock?: number;
  isOutOfStock?: boolean;
}

export interface IProductModel extends Model<IProduct> {
  calculateAverageRating(productId: mongoose.Types.ObjectId): Promise<number>;
}

/**
 * Variant schema
 */
const VariantSchema = new Schema<IVariant>(
  {
    variantName: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true },
    stock: { type: Number, required: true, min: 0, default: 0 },
    price: { type: Number, required: true, min: 0 },
    discount: { type: Number, min: 0, default: 0 },
    images: [{ type: String }],
    lowStockThreshold: { type: Number, default: 10 },
  },
  {
    _id: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/**
 * Product schema
 */
const ProductSchema = new Schema<IProduct, IProductModel>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, unique: true, required: true },
    description: { type: String, required: true, trim: true },
    categories: [{ type: Schema.Types.ObjectId, ref: "Category", default: [] }], // optional
    gender: { type: String, enum: ["men", "women", "children", "unisex"], default: "unisex" },
    images: [{ type: String }],
    variants: {
      type: [VariantSchema],
      required: true,
      validate: [(v: any) => Array.isArray(v) && v.length > 0, "Product must have at least one variant."],
    },
    discount: { type: Number, min: 0, default: 0 },
    minPrice: { type: Number, default: 0 },
    maxPrice: { type: Number, default: 0 },
    ratings: { type: Number, default: 0, min: 0, max: 5 },
    reviews: [{ type: Schema.Types.ObjectId, ref: "Review" }],
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    soldCount: { type: Number, default: 0, min: 0 },
    brand: { type: String, trim: true },
    tags: [{ type: String, index: true }],
    material: { type: String, trim: true },
    careInstructions: { type: String, trim: true },
    metaTitle: { type: String, trim: true },
    metaDescription: { type: String, trim: true },
    metaKeywords: [{ type: String }],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/**
 * Variant effectivePrice virtual
 */
VariantSchema.virtual("effectivePrice").get(function (this: any) {
  const product = this.ownerDocument() as any;
  const variantPrice = this.price ?? 0;
  const variantDiscount = this.discount ?? undefined;
  const productDiscount = product?.discount ?? 0;
  const discountToApply = variantDiscount !== undefined ? variantDiscount : productDiscount;
  const effective = variantPrice * (1 - (discountToApply ?? 0) / 100);
  return Math.round((effective + Number.EPSILON) * 100) / 100;
});

/**
 * Product virtuals: totalStock and isOutOfStock
 */
ProductSchema.virtual("totalStock").get(function (this: any) {
  if (!this.variants || !Array.isArray(this.variants)) return 0;
  return this.variants.reduce((sum: number, v: any) => sum + (v.stock || 0), 0);
});

ProductSchema.virtual("isOutOfStock").get(function (this: any) {
  return (this.totalStock ?? 0) <= 0;
});

/**
 * Pre-save middleware
 */
ProductSchema.pre<IProduct>("save", function (next) {
  if (this.isModified("name")) this.slug = slugify(this.name, { lower: true, strict: true });

  if (this.isModified("variants") || this.isModified("discount")) {
    if (this.variants && this.variants.length > 0) {
      const effPrices = this.variants.map((v: any) => {
        const variantDiscount = v.discount ?? undefined;
        const discountToApply = variantDiscount !== undefined ? variantDiscount : (this.discount ?? 0);
        return Math.round(((v.price ?? 0) * (1 - (discountToApply ?? 0) / 100) + Number.EPSILON) * 100) / 100;
      });
      this.minPrice = Math.min(...effPrices);
      this.maxPrice = Math.max(...effPrices);
    } else {
      this.minPrice = 0;
      this.maxPrice = 0;
    }
  }

  next();
});

/**
 * Statics
 */
ProductSchema.statics.calculateAverageRating = async function (productId: mongoose.Types.ObjectId) {
  try {
    const stats = await mongoose
      .model("Review")
      .aggregate([
        { $match: { product: productId, isApproved: true } },
        { $group: { _id: "$product", avgRating: { $avg: "$rating" } } },
      ]);

    const avg = stats.length > 0 ? Number(stats[0].avgRating.toFixed(2)) : 0;
    await this.findByIdAndUpdate(productId, { ratings: avg });
    return avg;
  } catch (err) {
    throw new Error("Error calculating average rating: " + err);
  }
};

/**
 * Indexes
 */
ProductSchema.index({ slug: 1 }, { unique: true });
ProductSchema.index({ categories: 1 });
ProductSchema.index({ gender: 1, categories: 1, isActive: 1, minPrice: 1 });
ProductSchema.index({ isActive: 1, isDeleted: 1 });
ProductSchema.index({ "variants.sku": 1 });
ProductSchema.index({ "variants.stock": 1 });
ProductSchema.index({ name: "text", description: "text" });

export const Product =
  (mongoose.models.Product as IProductModel) || mongoose.model<IProduct, IProductModel>("Product", ProductSchema);

export default Product;
