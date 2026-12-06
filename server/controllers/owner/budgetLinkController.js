// 💼 Item 10 Phase 4 (6 Dec 2026): the personal budget app's WhatsApp codes go through the LMS (owner plan 3m).
// The budget app makes the code and asks the LMS to send it. The LMS only passes it on, as a SECRET message (front
// of the queue, the logs show "[code hidden]") to the owner code group, the same place as the owner codes.
// - Only a request signed with BUDGET_CODE_SECRET (its own secret, not the one for the pay link) is accepted:
//   unsigned, wrongly signed, older than 5 minutes or from the future → refused. At most 10 codes an hour.
// - The code is never saved or logged here; the owner log only notes that one was sent.

const OwnerAudit = require('../../models/owner/OwnerAudit');
const N = require('../../utils/owner/notify');
const B = require('../../utils/owner/budgetLink');

const HOUR = 60 * 60 * 1000;
const PER_HOUR = 10;
const PURPOSES = {
  login: { title: 'Budget app login code', ifNot: 'If this was not you, change your budget app password.' },
  set_password: { title: 'Budget app password code', ifNot: 'It sets the password of your budget app. If this was not you, do not use it.' }
};

const message = (code, p) => `🔐 *${p.title}*\n\nYour code: *${code}*\nIt works once, for 5 minutes.\n\n${p.ifNot}\n\n*Learn With Ayman*`;

// POST /api/budget-link/code {purpose: 'login' | 'set_password', code: '123456'}, signed (X-LWA-Timestamp, X-LWA-Signature)
const sendBudgetCode = async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const check = B.checkSigned({
    secret: String(process.env.BUDGET_CODE_SECRET || ''),
    timestamp: req.get('X-LWA-Timestamp'),
    signature: req.get('X-LWA-Signature'),
    body: raw
  });
  if (!check.ok && check.why === 'not set up') return res.status(503).json({ message: 'The budget app link is not set up in the LMS.' });
  if (!check.ok) {
    console.warn(`💼 Budget app code request refused (${check.why}).`);
    return res.status(401).json({ message: 'Refused.' });
  }
  let b = null;
  try {
    b = JSON.parse(raw);
  } catch (e) {
    b = null;
  }
  const purpose = b && Object.prototype.hasOwnProperty.call(PURPOSES, b.purpose) ? PURPOSES[b.purpose] : null;
  const code = b && typeof b.code === 'string' && /^\d{6}$/.test(b.code) ? b.code : null;
  if (!purpose || !code) return res.status(400).json({ message: 'Bad request.' });

  const recent = await OwnerAudit.countDocuments({ action: 'budget-code-sent', createdAt: { $gte: new Date(Date.now() - HOUR) } });
  if (recent >= PER_HOUR) return res.status(429).json({ message: 'Too many codes this hour. Please wait a little and try again.' });

  const sent = N.sendSecret(await N.codeTarget(), message(code, purpose), `🔐 ${purpose.title} [code hidden]`);
  if (!sent) return res.status(503).json({ message: 'No WhatsApp code group is set in the LMS.' });
  await N.audit('budget-code-sent', { req, detail: { purpose: b.purpose } });
  return res.json({ ok: true });
};

module.exports = { sendBudgetCode, PER_HOUR };
