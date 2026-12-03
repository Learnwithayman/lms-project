// 💼 Item 10 (3 Dec 2026): owner messages (login codes) and the owner log.
// Codes go to the private code group (Q2b): the one saved on the owner Settings screen, else OWNER_WHATSAPP_TARGET.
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

const codeTarget = async () => {
  const s = await getSettings();
  return String((s && s.codeTarget) || process.env.OWNER_WHATSAPP_TARGET || '').trim();
};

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

module.exports = { getSettings, codeTarget, isGroupLink, sendSecret, audit, ipOf, _setSender };
