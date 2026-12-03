// 💼 Item 10 (3 Dec 2026): recurring business expenses. Each open month gets one copy of every active rule
// (on the 1st by the owner cron, or the first time the month is opened). A copy can be voided on its own and is
// never made twice (unique index on recurring + month). Closed months and future months get no copies.

const RecurringExpense = require('../../models/owner/RecurringExpense');
const BusinessExpense = require('../../models/owner/BusinessExpense');
const OwnerMonth = require('../../models/owner/OwnerMonth');
const { egpToUsdCents } = require('./money');
const { compareMonths, currentMonth, dateInMonth } = require('./time');

const ensureRecurring = async (month, now = new Date()) => {
  if (compareMonths(month, currentMonth(now)) > 0) return 0;
  if (await OwnerMonth.exists({ month, closedAt: { $ne: null } })) return 0;
  const rules = await RecurringExpense.find({
    active: true,
    fromMonth: { $lte: month },
    $or: [{ toMonth: '' }, { toMonth: { $gte: month } }]
  }).lean();
  let made = 0;
  for (const r of rules) {
    if (await BusinessExpense.exists({ recurring: r._id, month })) continue;
    const usdCents = r.currency === 'EGP' ? egpToUsdCents(r.amountCents, r.rateScaled) : r.amountCents;
    try {
      await BusinessExpense.create({
        date: dateInMonth(month, r.dayOfMonth), month, category: r.category, note: r.note,
        currency: r.currency, amountCents: r.amountCents, rateScaled: r.rateScaled || 0, usdCents, recurring: r._id
      });
      made += 1;
    } catch (e) {
      if (e.code !== 11000) throw e; // made at the same moment by another request
    }
  }
  return made;
};

module.exports = { ensureRecurring };
