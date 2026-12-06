// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD DEMO, to try the owner screens on this computer with FAKE data.
// - The data is fake and lives in a test database in memory (MongoDB 7.0.14, the one the tests use). It is gone
//   when this stops. The real .env is never loaded, so the real LMS database is never touched.
// - WhatsApp and PayPal are blocked: login codes are printed here, and a fake PayPal answers "Sync now".
// - Refuses to run on Render. The LMS never starts it; only a person on a developer computer does.
//
// Run (in server/):                     node scripts/ownerDemo.js
// Then the website (in client/, PowerShell):  $env:REACT_APP_API_URL='http://localhost:5055'; npm start
// and open http://localhost:3000/owner with the demo login below.
// 4 Dec: to try "First time? Set your password" too, start it with:   node scripts/ownerDemo.js --first-time
// 5 Dec: the fake PayPal payments have fake payer names and emails (who paid).
// 6 Dec (Phase 4), the two-app demo: start this with   node scripts/ownerDemo.js --budget-link
// and the budget app demo with   npm run demo -- --lms-link   (in the Budget App folder). An owner's pay or bonus
// recorded here is then sent to the budget app demo on this computer, and its login codes are printed here.

if (process.env.RENDER || process.env.NODE_ENV === 'production') {
  console.error('The owner demo only runs on a developer computer.');
  process.exit(1);
}

// Demo login (fake, for this in-memory demo database only)
const DEMO_EMAIL = 'owner@demo.test';
const DEMO_PASSWORD = 'demo-owner-pass-2026';
const PORT = Number(process.env.OWNER_DEMO_PORT) || 5055;
const MONGO_VERSION = '7.0.14'; // the one already downloaded for the tests (never downloaded on Render)
const FIRST_TIME = process.argv.includes('--first-time'); // 4 Dec: open "Set your password" for the demo owner
const BUDGET_LINK = process.argv.includes('--budget-link'); // 6 Dec (Phase 4): linked to the budget app demo on this computer

process.env.JWT_SECRET = 'owner-demo-only-secret';
process.env.OWNER_WHATSAPP_TARGET = 'https://chat.whatsapp.com/DEMOonlyCodeGroup1';
delete process.env.MONGO_URI;
delete process.env.PAYPAL_CLIENT_ID;
delete process.env.PAYPAL_CLIENT_SECRET;
// Phase 4: demo-only link values, the same in the budget app demo. Not secrets: they open nothing but these two demos.
delete process.env.BUDGET_APP_URL;
delete process.env.LWA_WEBHOOK_SECRET;
delete process.env.BUDGET_CODE_SECRET;
if (BUDGET_LINK) {
  process.env.BUDGET_APP_URL = process.env.BUDGET_DEMO_URL || 'http://127.0.0.1:5056';
  process.env.LWA_WEBHOOK_SECRET = 'demo-only-pay-link-value-2026';
  process.env.BUDGET_CODE_SECRET = 'demo-only-code-link-value-2026';
}

// No network: every axios call is refused (WhatsApp and PayPal use axios)
const axios = require('axios');
const blocked = async () => { throw new Error('Network calls are blocked in the owner demo.'); };
['get', 'post', 'put', 'patch', 'delete', 'request'].forEach((m) => { axios[m] = blocked; });

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

let MMS = null;
try {
  MMS = require('mongodb-memory-server-core'); // eslint-disable-line global-require
} catch (e) {
  console.error('The demo needs the test database package (mongodb-memory-server-core, a dev package). In server/, run: npm install');
  process.exit(1);
}

const User = require('../models/User');
const ClassSession = require('../models/ClassSession');
const PayrollHistory = require('../models/PayrollHistory');
const OwnerSettings = require('../models/owner/OwnerSettings');
const PaypalTxn = require('../models/owner/PaypalTxn');
const CollectedFor = require('../models/owner/CollectedFor');
const PayerHint = require('../models/owner/PayerHint');
const OtherIncome = require('../models/owner/OtherIncome');
const BusinessExpense = require('../models/owner/BusinessExpense');
const RecurringExpense = require('../models/owner/RecurringExpense');
const PayrollPayment = require('../models/owner/PayrollPayment');
const OwnerPayout = require('../models/owner/OwnerPayout');
const N = require('../utils/owner/notify');
const P = require('../utils/owner/paypalIncome');
const L = require('../utils/owner/ownerLogin');
const K = require('../utils/owner/keys');
const { addMonths, currentMonth, dateInMonth, dayIn, monthLabel, monthsFromTo } = require('../utils/owner/time');
const { egpToUsdCents } = require('../utils/owner/money');

// ---------- WhatsApp: the codes are printed here instead of being sent ----------
let quiet = false;
let lastText = '';
N._setSender((target, text) => {
  lastText = text;
  if (!quiet) console.log(`\n📱 WhatsApp to the code group (demo, NOT sent):\n   ${String(text).replace(/\n/g, '\n   ')}\n`);
  return Promise.resolve(true);
});

// ---------- Phase 4: the pay link sends with fetch (axios is blocked here), and only to this computer ----------
const BL = require('../utils/owner/budgetLink');
BL._setPoster(async (url, body, headers) => {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(url)) throw new Error('The demo only sends to this computer.');
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
});

// ---------- PayPal: a fake PayPal that has 2 new payments this month (seen after "Sync now") ----------
const fakePaypalRows = [];
const paypalRow = (id, code, value, fee, { date, payer, ref, name, email } = {}) => ({
  transaction_info: {
    transaction_id: id,
    transaction_event_code: code,
    transaction_status: 'S',
    transaction_initiation_date: date,
    transaction_amount: { currency_code: 'USD', value },
    fee_amount: { currency_code: 'USD', value: fee },
    ...(ref ? { paypal_reference_id: ref, paypal_reference_id_type: 'SUB' } : {})
  },
  payer_info: payer ? { account_id: payer, email_address: email, payer_name: { alternate_full_name: name } } : {}
});
P._setApi({
  hasKeys: () => true,
  resetToken: () => {},
  errorText: (e) => e.message,
  listTransactions: async ({ start, end }) => {
    const s = new Date(start);
    const e = new Date(end);
    const list = fakePaypalRows.filter((r) => {
      const d = new Date(r.transaction_info.transaction_initiation_date);
      return d >= s && d <= e;
    });
    return { transaction_details: list, total_pages: 1 };
  },
  listInvoices: async () => ({ items: [], total_pages: 1 })
});

// ---------- the same fake data every time (a small seeded random) ----------
let seed = 20261203;
const rand = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (list) => list[Math.floor(rand() * list.length)];
const paypalFee = (grossCents) => Math.round(grossCents * 0.0349) + 49; // like PayPal's 3.49% + $0.49
const round2 = (n) => Math.round(n * 100) / 100;

const seedData = async () => {
  const now = new Date();
  const thisMonth = currentMonth(now);
  const todayDay = Number(dayIn(now).slice(8, 10));
  const startMonth = addMonths(thisMonth, -13);
  const months = monthsFromTo(startMonth, thisMonth); // 14 months
  const lastMonth = addMonths(thisMonth, -1);
  // A day in month m that is already over (this month: only days before today)
  const pastDay = (m, from = 1, to = 28) => (m === thisMonth ? Math.min(between(from, to), Math.max(1, todayDay - 1)) : between(from, to));
  const when = (m, day) => {
    const d = dateInMonth(m, day);
    return d > now ? new Date(now.getTime() - 2 * 60 * 60 * 1000) : d;
  };

  // People (fake)
  await User.create({ name: 'Owner (demo)', email: DEMO_EMAIL, password: DEMO_PASSWORD, role: 'owner' });
  const owner = await User.findOne({ email: DEMO_EMAIL });
  const ayman = await User.create({ name: 'Ayman', email: 'ayman.teacher@demo.test', password: 'demo-teacher-pass-1', role: 'teacher', hourlyRate: 5 });
  const sara = await User.create({ name: 'Sara (demo)', email: 'sara@demo.test', password: 'demo-teacher-pass-2', role: 'teacher', hourlyRate: 6 });
  const omar = await User.create({ name: 'Omar (demo)', email: 'omar@demo.test', password: 'demo-teacher-pass-3', role: 'teacher', hourlyRate: 5.5 });
  const lina = await User.create({ name: 'Lina (demo)', email: 'lina@demo.test', password: 'demo-teacher-pass-4', role: 'teacher', hourlyRate: 4.5 });
  const teachers = [
    { u: ayman, hours: [16, 26] },
    { u: sara, hours: [38, 56] },
    { u: omar, hours: [30, 46] },
    { u: lina, hours: [18, 32] }
  ];

  // Settings: $1,500 fixed pay, $3,000 starting buffer, 14 months of history
  await OwnerSettings.create({
    key: 'main', ownerPayCents: 150000, bufferStartCents: 300000, startMonth, lastRateScaled: 502000,
    incomeSyncedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000), incomeSyncNote: 'Read 24 PayPal record(s); 0 new.'
  });

  // Recurring expenses (copied into each month by the server)
  await RecurringExpense.insertMany([
    { category: 'Software and tools', note: 'Video calls (monthly plan)', currency: 'USD', amountCents: 1599, dayOfMonth: 3, fromMonth: startMonth },
    { category: 'Software and tools', note: 'Email and files', currency: 'USD', amountCents: 1440, dayOfMonth: 5, fromMonth: startMonth },
    { category: 'Software and tools', note: 'Design tool', currency: 'USD', amountCents: 1499, dayOfMonth: 8, fromMonth: startMonth },
    { category: 'Phone and internet', note: 'Home internet', currency: 'EGP', amountCents: 120000, rateScaled: 502000, dayOfMonth: 10, fromMonth: startMonth }
  ]);

  const hana = K.payerKey('DEMOHANA');
  await PayerHint.create({ payerKey: hana, sort: 'others', feeBp: 1000, paypalFeeBy: 'me', label: 'Hana (demo)' });

  let students = 17;
  for (const [i, m] of months.entries()) {
    const isCurrent = m === thisMonth;
    const finished = !isCurrent;
    if (i % 3 === 0) students += 1;

    // PayPal: students' subscription payments ("Mine" automatically). This month: only the first days so far.
    const count = isCurrent ? Math.min(students, Math.max(0, todayDay - 1) * 3) : students;
    const txns = [];
    for (let k = 0; k < count; k += 1) {
      const gross = pick([10000, 12000, 12000, 14000, 16000]);
      const fee = paypalFee(gross);
      txns.push({
        txnId: `DEMO${m.replace('-', '')}S${k}`, date: when(m, pastDay(m)), month: m, eventCode: 'T0002', status: 'S',
        kind: 'payment', currency: 'USD', grossCents: gross, feeCents: fee, netCents: gross - fee,
        refType: 'SUB', refId: `I-DEMO${k}`, payerKey: K.payerKey(`DEMOSTUDENT${k}`), sortStatus: 'auto_mine',
        payerName: `Parent ${k + 1} (demo)`, payerEmail: `parent${k + 1}@demo.test`
      });
    }
    if (i === 5 || i === 11) { // a refund now and then
      txns.push({
        txnId: `DEMO${m.replace('-', '')}R1`, date: when(m, 20), month: m, eventCode: 'T1107', status: 'S', kind: 'refund',
        currency: 'USD', grossCents: -12000, feeCents: -370, netCents: -11630, sortStatus: 'auto_mine'
      });
    }
    if (txns.length) await PaypalTxn.insertMany(txns);

    // Money collected for someone else (Hana): 10% fee, PayPal fee paid by me
    if (i === 8 || m === lastMonth) {
      const gross = i === 8 ? 30000 : 25000;
      const fee = paypalFee(gross);
      const t = await PaypalTxn.create({
        txnId: `DEMO${m.replace('-', '')}H1`, date: when(m, 12), month: m, eventCode: 'T0000', status: 'S', kind: 'payment',
        currency: 'USD', grossCents: gross, feeCents: fee, netCents: gross - fee, payerKey: hana, sortStatus: 'others',
        sortedAt: when(m, 13), payerName: 'Hana (demo)', payerEmail: 'hana@demo.test'
      });
      const myShare = gross / 10 - fee;
      const theirShare = gross - gross / 10;
      const cf = await CollectedFor.create({
        source: 'paypal', paypalTxn: t._id, date: t.date, month: m, label: 'Hana (demo)', feeBp: 1000, paypalFeeBy: 'me',
        grossCents: gross, paypalFeeCents: fee, myShareCents: myShare, theirShareCents: theirShare,
        paidOut: i === 8
          ? [{ amountCents: theirShare, date: when(m, 20), method: 'Bank transfer' }]
          : [{ amountCents: 10000, date: when(m, 18), method: 'Vodafone Cash', note: 'First part' }]
      });
      await PaypalTxn.updateOne({ _id: t._id }, { collectedFor: cf._id });
    }

    // Payments still to sort: one last month (from Hana again) and one this month (a new payer)
    if (m === lastMonth) {
      await PaypalTxn.create({
        txnId: `DEMO${m.replace('-', '')}T1`, date: when(m, 26), month: m, eventCode: 'T0000', status: 'S', kind: 'payment',
        currency: 'USD', grossCents: 18000, feeCents: paypalFee(18000), netCents: 18000 - paypalFee(18000), payerKey: hana,
        payerName: 'Hana (demo)', payerEmail: 'hana@demo.test'
      });
    }
    if (isCurrent && todayDay > 1) {
      await PaypalTxn.create({
        txnId: `DEMO${m.replace('-', '')}T2`, date: when(m, 1), month: m, eventCode: 'T0006', status: 'S', kind: 'payment',
        currency: 'USD', grossCents: 9000, feeCents: paypalFee(9000), netCents: 9000 - paypalFee(9000), invoiceRef: 'DEMO-INV-0098',
        payerKey: K.payerKey('DEMONEWPAYER'), payerName: 'Khaled Mostafa (demo)', payerEmail: 'khaled.mostafa.family.account@demo.test'
      });
    }

    // Other income (outside PayPal)
    if (i === 6) {
      await OtherIncome.create({ date: when(m, 15), month: m, note: 'Workshop paid in cash', currency: 'USD', amountCents: 20000, usdCents: 20000 });
    }
    if (m === lastMonth) {
      await OtherIncome.create({
        date: when(m, 9), month: m, note: 'Local student, paid in EGP', currency: 'EGP', amountCents: 250000, rateScaled: 502000,
        usdCents: egpToUsdCents(250000, 502000)
      });
    }

    // One-off expenses
    const extra = [];
    if (i % 2 === 0 || isCurrent) extra.push({ category: 'Marketing', note: 'Social media ads', amountCents: between(60, 140) * 100 });
    if (i === 4) extra.push({ category: 'Equipment', note: 'USB microphone', amountCents: 8900 });
    if (i === 9) extra.push({ category: 'Other', note: 'Website domain (1 year)', amountCents: 1800 });
    if (i === 10) extra.push({ category: 'Bank and fees', note: 'Bank transfer fee', currency: 'EGP', amountCents: 15000, rateScaled: 498500 });
    for (const x of extra) {
      const currency = x.currency || 'USD';
      await BusinessExpense.create({
        date: when(m, pastDay(m, 2, 25)), month: m, category: x.category, note: x.note, currency, amountCents: x.amountCents,
        rateScaled: x.rateScaled || 0, usdCents: currency === 'EGP' ? egpToUsdCents(x.amountCents, x.rateScaled) : x.amountCents
      });
    }
    if (m === lastMonth) {
      await BusinessExpense.create({
        date: when(m, 14), month: m, category: 'Marketing', note: 'Social media ads (typed twice)', currency: 'USD', amountCents: 9500,
        usdCents: 9500, voidedAt: when(m, 15), voidReason: 'Typed twice by mistake'
      });
    }

    // Teacher payroll: finished months have a payroll slip (like the LMS's monthly payroll); this month is estimated
    // from the classes done so far
    if (finished) {
      const [y] = m.split('-').map(Number);
      for (const t of teachers) {
        const hours = between(t.hours[0], t.hours[1]);
        const base = round2(hours * t.u.hourlyRate);
        const adj = rand() < 0.25 ? 10 : 0;
        await PayrollHistory.create({
          month: monthLabel(m), year: y, teacherId: t.u._id, name: t.u.name, email: t.u.email, totalHours: hours,
          hourlyRate: t.u.hourlyRate, baseEarnings: base, adjustmentsTotal: adj, finalEarnings: round2(base + adj)
        });
        const unpaid = m === lastMonth && t.u === lina; // Lina's last month is still to pay
        if (t.u !== ayman && !unpaid) {
          await PayrollPayment.create({
            teacher: t.u._id, month: m, amountCents: Math.round((base + adj) * 100), date: when(addMonths(m, 1), 2), method: 'Bank transfer'
          });
        }
      }
    } else {
      for (const t of teachers) {
        const classes = Math.max(0, Math.min(between(2, 5), (todayDay - 1) * 2));
        for (let c = 0; c < classes; c += 1) {
          await ClassSession.create({ teacher: t.u._id, subject: 'Arabic', startTime: when(m, pastDay(m)), durationMinutes: 60, status: 'completed' });
        }
      }
    }

    // Owner's pay (and one bonus), recorded every finished month
    // (Phase 4: with --budget-link they count as delivered already, so only what is recorded now is sent)
    if (finished) {
      const delivery = BUDGET_LINK ? { delivery: { status: 'delivered', attempts: 1, deliveredAt: when(m, 28) } } : {};
      await OwnerPayout.create({ kind: 'owner_pay', month: m, amountCents: 150000, paidAt: when(m, 28), eventId: crypto.randomUUID(), note: '', ...delivery });
      if (i === 7) {
        await OwnerPayout.create({ kind: 'bonus', month: m, amountCents: 50000, paidAt: when(m, 28), eventId: crypto.randomUUID(), note: 'Strong month', ...delivery });
      }
    }
  }

  // Fake PayPal: 2 new payments this month that appear after "Sync now"
  const fresh = new Date(now.getTime() - 90 * 60 * 1000).toISOString();
  fakePaypalRows.push(
    paypalRow('DEMOSYNC1', 'T0002', '120.00', '-4.68', { date: fresh, ref: 'I-DEMOSYNC1', payer: 'DEMOSTUDENTX', name: 'Parent X (demo)', email: 'parent.x@demo.test' }),
    paypalRow('DEMOSYNC2', 'T0000', '75.00', '-3.11', { date: fresh, payer: 'DEMOHANA', name: 'Hana (demo)', email: 'hana@demo.test' })
  );

  const backup = await L.makeBackupCodes(owner._id);
  return { months, startMonth, thisMonth, backup };
};

// Log in like the owner page does (the code is read from the fake WhatsApp) and close the oldest 11 months in order
const closeOldMonths = async (base, months) => {
  quiet = true;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${path}: ${res.status} ${data.message || ''}`);
    return data;
  };
  const start = await call('POST', '/login/start', { email: DEMO_EMAIL, password: DEMO_PASSWORD });
  const code = (/\*(\d{6})\*/.exec(lastText) || [])[1];
  const { token } = await call('POST', '/login/verify', { challengeId: start.challengeId, code });
  for (const m of months.slice(0, 11)) await call('POST', `/months/${m}/close`, {}, token);
  await call('POST', '/logout', {}, token);
  quiet = false;
};

const main = async () => {
  console.log('💼 Owner demo: starting the in-memory test database (fake data only)…');
  const mongod = await MMS.MongoMemoryServer.create({ binary: { version: MONGO_VERSION, checkMD5: true } });
  await mongoose.connect(mongod.getUri(), { dbName: 'owner_demo' });
  const host = mongoose.connection.host;
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error(`Refusing to use a database on ${host}.`);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const app = express();
  app.use(cors({ origin: ['http://localhost:3000', 'http://127.0.0.1:3000'] }));
  app.use('/api/budget-link', require('../routes/budgetLinkRoutes')); // eslint-disable-line global-require
  app.use(express.json());
  app.use('/api/owner', require('../routes/ownerRoutes')); // eslint-disable-line global-require
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    res.status(500).json({ message: 'Something went wrong in the demo.' });
  });
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(PORT, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });

  const { months, backup } = await seedData();
  await closeOldMonths(`http://127.0.0.1:${PORT}/api/owner`, months);
  if (FIRST_TIME) await L.openPasswordSetup({ email: DEMO_EMAIL });

  console.log([
    '',
    '────────────────────────────────────────────────────────────────────',
    ' 💼 Owner demo is ready: FAKE data, in memory only, nothing is sent',
    `    Server:   http://localhost:${PORT}/api/owner`,
    "    Website:  in client/ (PowerShell): $env:REACT_APP_API_URL='http://localhost:" + PORT + "'; npm start",
    '              then open http://localhost:3000/owner',
    `    Login:    ${DEMO_EMAIL}  /  ${DEMO_PASSWORD}`,
    ...(FIRST_TIME ? ['    First time: "Set your password" is open for 48 hours for the demo email'] : []),
    '    Codes:    the WhatsApp code is printed here when you log in',
    ...(BUDGET_LINK ? [`    Budget:   pay and bonuses recorded now are sent to the budget app demo (${process.env.BUDGET_APP_URL}); its codes are printed here`] : []),
    `    Backup:   ${backup.slice(0, 3).join(', ')} (each works once)`,
    `    Months:   ${monthLabel(months[0])} to ${monthLabel(months[10])} closed; the last 3 open`,
    '    Ctrl+C stops the demo and deletes all its data.',
    '────────────────────────────────────────────────────────────────────',
    ''
  ].join('\n'));

  // Phase 4: the every-minute send job of the LMS, every 15 seconds here
  const linkTimer = BUDGET_LINK ? setInterval(() => { BL.deliverDue().catch(() => {}); }, 15 * 1000) : null;

  const stop = async () => {
    console.log('\nStopping the owner demo (deleting its data)…');
    if (linkTimer) clearInterval(linkTimer);
    server.close();
    await mongoose.disconnect().catch(() => {});
    await mongod.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
};

main().catch((e) => {
  console.error('💼 Owner demo failed to start:', e.message);
  process.exit(1);
});
