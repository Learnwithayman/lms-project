const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): a business expense that repeats every month. Each month's copy is made on the 1st
// (or when the month is first opened) and can then be voided on its own.
const recurringExpenseSchema = new mongoose.Schema(
  {
    category: { type: String, default: 'Other' },
    note: { type: String, default: '' },
    currency: { type: String, enum: ['USD', 'EGP'], default: 'USD' },
    amountCents: { type: Number, required: true },
    rateScaled: { type: Number, default: 0 },               // EGP only: the rate used for its monthly copies
    dayOfMonth: { type: Number, default: 1, min: 1, max: 28 },
    fromMonth: { type: String, required: true },
    toMonth: { type: String, default: '' },                 // '' = no end
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('RecurringExpense', recurringExpenseSchema, 'owner_recurring_expenses');
