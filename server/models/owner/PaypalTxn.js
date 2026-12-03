const mongoose = require('mongoose');

// 💼 Item 10 (3 Dec 2026): a copy of one PayPal payment or refund, read with PayPal "Transaction search" (read-only).
// Amounts in cents. feeCents is the PayPal fee as a cost (a payment: positive; a refund that gives the fee back: negative).
// No payer email or name is saved: only a scrambled payer code, for the "same as last time" suggestion.
const paypalTxnSchema = new mongoose.Schema(
  {
    txnId: { type: String, required: true, unique: true },
    date: { type: Date, required: true },
    month: { type: String, required: true, index: true },   // Cairo month 'YYYY-MM'
    eventCode: { type: String, default: '' },               // e.g. T0002 subscription payment, T1107 refund
    status: { type: String, default: '' },                  // S = done
    kind: { type: String, enum: ['payment', 'refund'], required: true },
    currency: { type: String, default: 'USD' },
    grossCents: { type: Number, required: true },
    feeCents: { type: Number, default: 0 },
    netCents: { type: Number, required: true },
    // for a payment in another currency: the USD amounts typed in when it is sorted
    usdGrossCents: { type: Number, default: null },
    usdFeeCents: { type: Number, default: null },
    invoiceRef: { type: String, default: '' },              // PayPal's invoice field on the payment
    invoiceId: { type: String, default: '' },               // INV2-… when matched
    recurringId: { type: String, default: '' },             // RI-… when the invoice is from a recurring series
    refType: { type: String, default: '' },                 // paypal_reference_id_type (SUB = subscription, TXN = another payment)
    refId: { type: String, default: '' },
    payerKey: { type: String, default: '' },
    // sorting (4.3b): auto_mine = subscription / recurring series / refund of mine; to_sort = waiting for Ayman
    sortStatus: { type: String, enum: ['auto_mine', 'mine', 'others', 'to_sort'], default: 'to_sort', index: true },
    sortNote: { type: String, default: '' },
    collectedFor: { type: mongoose.Schema.Types.ObjectId, ref: 'CollectedFor', default: null },
    sortedAt: { type: Date, default: null },
    lateForClosedMonth: { type: Boolean, default: false }   // arrived after its month was closed
  },
  { timestamps: true }
);

module.exports = mongoose.model('PaypalTxn', paypalTxnSchema, 'owner_paypal_txns');
