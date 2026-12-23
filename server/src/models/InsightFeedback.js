import mongoose from 'mongoose';

// <kind>.<subject>.<instance>. The subject is a hash, so no category, note or amount is
// stored here as plain text (see services/caseFiles/feedback.js).
export const FINDING_ID =
  /^(bill-upcoming|category-high|unusual-charge|possible-duplicate|recurring-price-up|recurring-untracked)\.[0-9a-f]{16}\.[0-9a-z-]{1,32}$/;
export const VERDICTS = ['useful', 'dismiss'];
export const FEEDBACK_DAYS = 180;

// What a user answered on a Case Files finding: "Useful" or "Dismiss".
const insightFeedbackSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    findingId: { type: String, required: true, match: FINDING_ID },
    verdict: { type: String, enum: VERDICTS, required: true },
  },
  { timestamps: true },
);

// One answer per user and finding: answering again replaces it.
insightFeedbackSchema.index({ userId: 1, findingId: 1 }, { unique: true });
// MongoDB deletes an answer 180 days after it was last given.
insightFeedbackSchema.index({ updatedAt: 1 }, { expireAfterSeconds: FEEDBACK_DAYS * 24 * 60 * 60 });

export default mongoose.model('InsightFeedback', insightFeedbackSchema);
