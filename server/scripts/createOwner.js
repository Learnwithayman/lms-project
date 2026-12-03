// 💼 Item 10 (3 Dec 2026): create the separate OWNER account for the Owner Dashboard.
//
// Ayman runs this HIMSELF, once, in his own terminal, from the LMS server folder (it reads server/.env):
//     node scripts/createOwner.js
// Run it only after the owner code is live on Render.
// - He types the owner email and password here (the password is not shown on screen and never printed).
// - The 10 one-time BACKUP CODES are shown ONCE: write them down and keep them offline.
// - Optional: paste the private WhatsApp code group link (or set it later on the owner Settings page).
// If an owner account already exists, no second one is made: it can only make NEW backup codes.
// Nothing else in the LMS is changed.

const path = require('path');
const fs = require('fs');
const readline = require('readline');

const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  console.error('❌ No .env file in the server folder. Run this from the LMS server folder that has the .env file.');
  process.exit(1);
}
require('dotenv').config({ path: envPath, quiet: true });

const mongoose = require('mongoose');
const User = require('../models/User');
const { makeBackupCodes } = require('../utils/owner/ownerLogin');
const N = require('../utils/owner/notify');

// A normal question (what is typed is shown)
const askLine = (question) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(question, (answer) => {
    rl.close();
    resolve(String(answer || '').trim());
  });
});

// A hidden question (what is typed is NOT shown)
const askHidden = (question) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  process.stdout.write(question);
  rl._writeToOutput = () => {};
  rl.question('', (answer) => {
    rl.close();
    process.stdout.write('\n');
    resolve(String(answer || ''));
  });
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const printCodes = (codes) => {
  console.log('\n🔑 BACKUP CODES (shown only this once). Write them down and keep them offline.');
  console.log('   Each one works once, instead of the WhatsApp code, when the phone or MacroDroid is down.\n');
  codes.forEach((c, i) => console.log(`   ${String(i + 1).padStart(2, ' ')}. ${c}`));
  console.log('');
};

const main = async () => {
  if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
    console.error('❌ MONGO_URI or JWT_SECRET is missing in .env.');
    return 1;
  }
  await mongoose.connect(process.env.MONGO_URI);

  const existing = await User.findOne({ role: 'owner' }).select('_id').lean();
  if (existing) {
    console.log('ℹ️ An owner account already exists, so no second one is made.');
    const answer = await askLine('Make NEW backup codes? The old ones stop working. Type YES to continue: ');
    if (answer !== 'YES') {
      console.log('Nothing changed.');
      return 0;
    }
    const codes = await makeBackupCodes(existing._id, 10);
    await N.audit('backup-codes-renewed', { by: existing._id, detail: { from: 'script' } });
    printCodes(codes);
    return 0;
  }

  const email = (await askLine('Owner email (a NEW email, not used by any LMS account): ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('❌ That does not look like an email. Nothing was created.');
    return 1;
  }
  if (await User.exists({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') })) {
    console.error('❌ An LMS account already uses this email. Please use a different email. Nothing was created.');
    return 1;
  }
  const password = await askHidden('Owner password (at least 12 characters; not shown while you type): ');
  if (password.length < 12) {
    console.error('❌ The password must have at least 12 characters. Nothing was created.');
    return 1;
  }
  const again = await askHidden('Type the same password again: ');
  if (again !== password) {
    console.error('❌ The two passwords are not the same. Nothing was created.');
    return 1;
  }
  const name = (await askLine('Name to show (press Enter for "Owner"): ')) || 'Owner';

  const user = await User.create({ name, email, password, role: 'owner' }); // the password is scrambled on save
  const codes = await makeBackupCodes(user._id, 10);
  await N.audit('owner-created', { by: user._id, detail: { from: 'script' } });
  console.log('\n✅ Owner account created. Log in at the /owner page (not the normal login).');
  printCodes(codes);

  const link = await askLine('Paste the private WhatsApp code group link, or press Enter to skip (you can set it later in Settings): ');
  if (link) {
    if (N.isGroupLink(link)) {
      const settings = await N.getSettings();
      settings.codeTarget = link;
      await settings.save();
      await N.audit('code-group-changed', { by: user._id, detail: { from: 'script' } });
      console.log('✅ Code group saved.');
    } else {
      console.log('⚠️ That is not a WhatsApp group invite link, so it was not saved. You can set it later in Settings.');
    }
  }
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
