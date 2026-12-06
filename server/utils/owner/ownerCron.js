// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD daily job, 9:40 AM Cairo (after the 9:00 PayPal cycles sync and the
// 9:15 / 9:30 billing alerts). Does nothing until the owner account exists (scripts/createOwner.js).
// - Makes this month's copies of the recurring business expenses (once per rule per month, so running it daily
//   also covers a server restart on the 1st).
// - Reads PayPal income (read-only): this month, plus last month during the first 5 days. Skipped without PayPal keys.
// Phase 4 (6 Dec): plus an every-minute job that sends the owner's pay and bonuses that are due to the personal
// budget app (budgetLink.js). It does nothing until BUDGET_APP_URL and LWA_WEBHOOK_SECRET are set on Render.

const cron = require('node-cron');
const User = require('../../models/User');
const paypalApi = require('../paypalApi');
const { ensureRecurring } = require('./recurring');
const { syncIncome } = require('./paypalIncome');
const { deliverDue } = require('./budgetLink');
const { currentMonth } = require('./time');

const runDaily = async (now = new Date()) => {
  try {
    if (!(await User.exists({ role: 'owner' }))) return { skipped: 'no owner account' };
    const out = { recurring: await ensureRecurring(currentMonth(now), now), income: 'skipped (no PayPal keys)' };
    if (paypalApi.hasKeys()) {
      try {
        out.income = (await syncIncome({ now })).note;
      } catch (e) {
        out.income = e.message; // also shown on the owner Settings screen
      }
    }
    console.log(`💼 Owner daily job: ${out.recurring} recurring expense(s) added; PayPal income: ${out.income}`);
    return out;
  } catch (e) {
    console.error('💼 Owner daily job failed:', e.message);
    return { error: e.message };
  }
};

cron.schedule('40 9 * * *', () => runDaily(), { timezone: 'Africa/Cairo' });
cron.schedule('* * * * *', () => { deliverDue().catch(() => {}); }, { timezone: 'Africa/Cairo' });

module.exports = { runDaily };
