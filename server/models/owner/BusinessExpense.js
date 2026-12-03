const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): one business expense. Never deleted: a mistake is voided with a reason.
// An EGP expense keeps its EGP amount and the rate; usdCents is what counts.
const businessExpenseSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    month: { type: String, required: true, index: true },
    category: { type: String, default: 'Other' },
    note: { type: String, default: '' },
    currency: { type: String, enum: ['USD', 'EGP'], default: 'USD' },
    amountCents: { type: Number, required: true },
    rateScaled: { type: Number, default: 0 },
    usdCents: { type: Number, required: true },
    recurring: { type: mongoose.Schema.Types.ObjectId, ref: 'RecurringExpense', default: null },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, default: '' }
  },
  { timestamps: true }
);
// one copy of a recurring expense per month
businessExpenseSchema.index({ recurring: 1, month: 1 }, { unique: true, partialFilterExpression: { recurring: { $type: 'objectId' } } });

module.exports = mongoose.model('BusinessExpense', businessExpenseSchema, 'owner_expenses');
