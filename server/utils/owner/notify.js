// 💼 Item 10 (3 Dec 2026): owner messages (login codes) and the owner log.
// Codes go to the private code group (Q2b): the one saved on the owner Settings screen, else OWNER_WHATSAPP_TARGET,
// else (4 Dec, Ayman chose the easier start) the admin WhatsApp group, so no new group is needed.
// They are sent as SECRET messages: front of the queue, and the logs show "[code hidden]" instead of the code.

const OwnerSettings = require('../../models/owner/OwnerSettings');
const OwnerAudit = require('../../models/owner/OwnerAudit');

let sender = (target, text, logText) => require('../whatsappBot').sendSecretMessage(target, text, logText);
const _setSender = (fn) => { sender = fn; }; // tests only

const getSettings = async () => {
  const found = await OwnerSettings.findOne({ key: 'main' });
  if (found) return found;
  try {
    return await OwnerSettings.create({ key: 'main' });
  } catch (e) {
    return OwnerSettings.findOne({ key: 'main' }); // created at the same moment by another request
  }
};

// 4 Dec: the admin WhatsApp group, the one that already gets the LMS alerts (the same target as whatsappBot.js)
const adminGroup = () => String(process.env.ADMIN_WHATSAPP_NUMBER || 'https://chat.whatsapp.com/BYFE1IPRs2KGJNhGaxvpJd').trim();

// Where owner codes go, and why: 'settings' | 'render' | 'admin' | 'none'
const codeTargetOf = (s) => {
  if (s && s.codeTarget) return { target: String(s.codeTarget).trim(), from: 'settings' };
  if (process.env.OWNER_WHATSAPP_TARGET) return { target: String(process.env.OWNER_WHATSAPP_TARGET).trim(), from: 'render' };
  const admin = adminGroup();
  return admin ? { target: admin, from: 'admin' } : { target: '', from: 'none' };
};

const codeTarget = async () => codeTargetOf(await getSettings()).target;

const isGroupLink = (link) => /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/.test(String(link || '').trim());

// Hand a secret message to the phone queue (not awaited: the queue may wait up to 20 seconds between messages)
const sendSecret = (target, text, logText) => {
  if (!target) return false;
  try {
    Promise.resolve(sender(target, text, logText)).catch((e) => console.error('💼 Owner code send failed:', e.message));
    return true;
  } catch (e) {
    console.error('💼 Owner code send failed:', e.message);
    return false;
  }
};

const ipOf = (req) => String((req && (req.headers['x-forwarded-for'] || req.ip)) || '').split(',')[0].trim().slice(0, 60);

const audit = async (action, { req = null, by = null, detail = {} } = {}) => {
  try {
    await OwnerAudit.create({ action, by: by || (req && req.owner && req.owner._id) || null, detail, ip: ipOf(req) });
  } catch (e) {
    console.error('💼 Owner log write failed:', e.message);
  }
};

module.exports = { getSettings, codeTarget, codeTargetOf, adminGroup, isGroupLink, sendSecret, audit, ipOf, _setSender };
