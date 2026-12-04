// 💼 Item 10 (4 Dec 2026): the EASY owner start (Ayman chose it on 4 Dec, instead of typing in createOwner.js).
//
// Run from the LMS server folder (it reads server/.env):
//     node scripts/ownerSetup.js the-owner@email.com
// - No owner account yet: it is made with this email and a random password that nobody knows.
// - The owner account already has this email (for example a forgotten password): nothing new is made.
// Either way, "First time? Set your password" on the owner page then works for 48 hours: the owner types the email
// and a new password, a 6-digit code goes to WhatsApp (the owner code group, else the admin group), and the password
// is saved only when that code is typed. Nothing secret is printed here (no password, code or link).
// Backup codes are optional: scripts/createOwner.js still makes them (run it and type YES).

const path = require('path');
const fs = require('fs');

const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  console.error('❌ No .env file in the server folder. Run this from the LMS server folder that has the .env file.');
  process.exit(1);
}
require('dotenv').config({ path: envPath, quiet: true });

const mongoose = require('mongoose');
const { openPasswordSetup } = require('../utils/owner/ownerLogin');

const main = async () => {
  const email = String(process.argv[2] || '').trim();
  if (!email) {
    console.error('❌ Please give the owner email: node scripts/ownerSetup.js the-owner@email.com');
    return 1;
  }
  if (!process.env.MONGO_URI) {
    console.error('❌ MONGO_URI is missing in .env.');
    return 1;
  }
  await mongoose.connect(process.env.MONGO_URI);
  const r = await openPasswordSetup({ email });
  const until = r.until.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  console.log(r.created ? '✅ Owner account made (with a password nobody knows yet).' : 'ℹ️ The owner account already has this email, so nothing new was made.');
  console.log(`✅ "Set your password" is open on the owner page until ${until} (Cairo time).`);
  console.log('   Open lms.learnwithayman.com/owner and click "First time? Set your password".');
  return 0;
};

main()
  .then(async (code) => {
    await mongoose.disconnect();
    process.exit(code);
  })
  .catch(async (e) => {
    console.error('❌ Stopped:', e.message);
    try { await mongoose.disconnect(); } catch (err) { /* already closed */ }
    process.exit(1);
  });
