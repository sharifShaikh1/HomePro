// src/models/review.model.ts
import mongoose, { Document, Schema, Model } from "mongoose";
import { Product } from "./product.model";
import { User } from "./user.model"; // make sure you have a User model

/**
 * Interfaces
 */
export interface IReview extends Document {
  product: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  rating: number; // 1-5
  comment?: string;
  isApproved: boolean; // for moderation
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IReviewModel extends Model<IReview> {
  addReview(
    productId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
    rating: number,
    comment?: string
  ): Promise<IReview>;
}

/**
 * Review Schema
 */
const ReviewSchema = new Schema<IReview, IReviewModel>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true },
    isApproved: { type: Boolean, default: true }, // set false if moderation needed
  },
  {
    timestamps: true,
  }
);

/**
 * Static: addReview
 * - creates a review
 * - pushes review into product.reviews
 * - pushes review into user.reviews
 * - recalculates product average rating
 */
ReviewSchema.statics.addReview = async function (
  productId: mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId,
  rating: number,
  comment?: string
) {
  const review = await this.create({
    product: productId,
    user: userId,
    rating,
    comment,
    isApproved: true, // or false if moderation system
  });

  // Push the review ID into product.reviews array
  await Product.findByIdAndUpdate(productId, { $push: { reviews: review._id } });

  // Push the review ID into user.reviews array
  await User.findByIdAndUpdate(userId, { $push: { reviews: review._id } });

  // Recalculate product rating
  await Product.calculateAverageRating(productId);

  return review;
};

/**
 * Indexes
 */
ReviewSchema.index({ product: 1 });
ReviewSchema.index({ user: 1, product: 1 }, { unique: true }); // one review per user per product

/**
 * Model export
 */
export const Review =
  (mongoose.models.Review as IReviewModel) || mongoose.model<IReview, IReviewModel>("Review", ReviewSchema);

export default Review;
