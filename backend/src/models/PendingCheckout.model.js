const mongoose = require("mongoose");

/**
 * Server-side checkout snapshot for recovery after 3DS / webhook / client failure.
 * Linked to Stripe PaymentIntent via paymentIntentId and metadata.pending_checkout_id.
 */
const pendingCheckoutSchema = new mongoose.Schema(
  {
    paymentIntentId: { type: String, default: "", index: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ["draft", "linked", "completed", "failed"],
      default: "draft",
    },
  },
  { timestamps: true },
);

pendingCheckoutSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 }); // TTL 7 days

module.exports = mongoose.model("PendingCheckout", pendingCheckoutSchema);
