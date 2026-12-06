// 💼 Item 10 (3 Dec 2026): small helpers shared by the owner controllers.

const { egpToUsdCents } = require('../../utils/owner/money');
const { currentMonth, compareMonths } = require('../../utils/owner/time');
const { need, amountIn, monthIn, rateIn } = require('../../utils/owner/errors');

const bodyOf = (req) => req.body || {};

// ?month=YYYY-MM, else this month (Cairo)
const monthFrom = (req) => (req.query && req.query.month ? monthIn(String(req.query.month)) : currentMonth());

const notFuture = (month) => need(compareMonths(month, currentMonth()) <= 0, 'That month has not started yet.');

// An amount in USD, or in EGP with its rate (both are kept; the USD amount is what counts)
const moneyIn = (b) => {
  const currency = String(b.currency || 'USD').trim().toUpperCase();
  need(currency === 'USD' || currency === 'EGP', 'Currency must be USD or EGP.');
  const amountCents = amountIn(b.amount);
  if (currency === 'USD') return { currency, amountCents, rateScaled: 0, usdCents: amountCents };
  const rateScaled = rateIn(b.rate);
  const usdCents = egpToUsdCents(amountCents, rateScaled);
  need(usdCents > 0, 'That amount is too small at this rate.');
  return { currency, amountCents, rateScaled, usdCents };
};

const payoutOut = (p) => ({
  id: String(p._id),
  kind: p.kind,
  month: p.month,
  amountCents: p.amountCents,
  currency: p.currency,
  paidAt: p.paidAt,
  note: p.note,
  overAvailable: !!p.overAvailable,
  delivery: {
    status: (p.delivery && p.delivery.status) || 'not_sent',
    attempts: (p.delivery && p.delivery.attempts) || 0,
    lastError: (p.delivery && p.delivery.lastError) || '',
    deliveredAt: (p.delivery && p.delivery.deliveredAt) || null,
    nextAttemptAt: (p.delivery && p.delivery.nextAttemptAt) || null // Phase 4: when the next try is
  },
  voided: !!p.voidedAt,
  voidReason: p.voidReason || ''
});

module.exports = { bodyOf, monthFrom, notFuture, moneyIn, payoutOut };
