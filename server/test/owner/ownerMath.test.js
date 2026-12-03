// 💼 Item 10: owner maths (no database)
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../../utils/owner/ownerMath');
const T = require('../../utils/owner/time');

test('money collected for someone else: the 5 examples from the plan ($100, PayPal fee $5)', () => {
  const run = (feeBp, paypalFeeBy) => O.collectedShares({ grossCents: 10000, paypalFeeCents: 500, feeBp, paypalFeeBy });
  assert.deepEqual(run(1000, 'me'), { feeCents: 1000, myShareCents: 500, theirShareCents: 9000 });
  assert.deepEqual(run(1000, 'them'), { feeCents: 1000, myShareCents: 1000, theirShareCents: 8500 });
  assert.deepEqual(run(500, 'them'), { feeCents: 500, myShareCents: 500, theirShareCents: 9000 });
  assert.deepEqual(run(0, 'them'), { feeCents: 0, myShareCents: 0, theirShareCents: 9500 });
  assert.deepEqual(run(0, 'me'), { feeCents: 0, myShareCents: -500, theirShareCents: 10000 });
});

test('shares always add up to the money that arrived', () => {
  for (const gross of [10000, 9999, 12345, 1]) {
    for (const fee of [0, 250, 1000, 333]) {
      for (const by of ['me', 'them']) {
        const pp = Math.round(gross * 0.05);
        const s = O.collectedShares({ grossCents: gross, paypalFeeCents: pp, feeBp: fee, paypalFeeBy: by });
        assert.equal(s.myShareCents + s.theirShareCents, gross - pp, `${gross} ${fee} ${by}`);
      }
    }
  }
});

test('a refund for someone else reduces what is held for them', () => {
  const s = O.collectedShares({ grossCents: -10000, paypalFeeCents: -310, feeBp: 0, paypalFeeBy: 'them' });
  assert.equal(s.theirShareCents, -9690);
  assert.equal(s.myShareCents, 0);
});

test('month numbers: net income, profit', () => {
  const n = O.monthNumbers({
    paypal: { grossCents: 300000, feeCents: 15000, netCents: 285000 },
    collectionFeesCents: 500, otherIncomeCents: 10000, expensesCents: 20000, payrollOwedCents: 150000
  });
  assert.equal(n.netIncomeCents, 295500);
  assert.equal(n.profitCents, 125500);
  const n2 = O.monthNumbers({ paypal: { grossCents: 1000, feeCents: 100 } });
  assert.equal(n2.paypalNetCents, 900);
});

test('buffer: strong month keeps the extra, weak month uses the buffer', () => {
  // fixed pay $1,500; strong month profit $2,000; buffer starts at $600
  const strong = { bufferStartCents: 60000, profitCents: 200000, ownerPaidCents: 150000, bonusPaidCents: 0 };
  assert.equal(O.bufferEndCents(strong), 110000);
  // weak month profit $400: buffer covers $1,100 of the pay
  const weak = { bufferStartCents: 110000, profitCents: 40000, ownerPaidCents: 150000, bonusPaidCents: 0 };
  assert.equal(O.bufferEndCents(weak), 0);
});

test('never below zero: the pay box suggests only what is there', () => {
  // the example from question 5: pay $1,500, profit $400, buffer $600 → only $1,000 is there
  const available = O.availableCents({ bufferStartCents: 60000, profitCents: 40000, ownerPaidCents: 0, bonusPaidCents: 0 });
  assert.equal(available, 100000);
  assert.equal(O.suggestOwnerPay({ fixedPayCents: 150000, ownerPaidCents: 0, available }), 100000);
  // a normal month: the full fixed pay
  assert.equal(O.suggestOwnerPay({ fixedPayCents: 150000, ownerPaidCents: 0, available: 500000 }), 150000);
  // part of the pay already recorded this month
  assert.equal(O.suggestOwnerPay({ fixedPayCents: 150000, ownerPaidCents: 100000, available: 400000 }), 50000);
  // nothing available
  assert.equal(O.suggestOwnerPay({ fixedPayCents: 150000, ownerPaidCents: 0, available: -2000 }), 0);
});

test('a payout over what is available needs the extra confirm', () => {
  assert.deepEqual(O.checkPayout({ amountCents: 150000, available: 100000 }), { over: true, allowed: false, overByCents: 50000 });
  assert.deepEqual(O.checkPayout({ amountCents: 150000, available: 100000, confirmOver: true }), { over: true, allowed: true, overByCents: 50000 });
  assert.deepEqual(O.checkPayout({ amountCents: 100000, available: 100000 }), { over: false, allowed: true, overByCents: 0 });
  assert.deepEqual(O.checkPayout({ amountCents: 100, available: -500 }), { over: true, allowed: false, overByCents: 100 });
});

test('months follow Cairo time', () => {
  // 31 Oct 2026 23:30 UTC = 1 Nov 2026 01:30 Cairo (UTC+2 in winter)
  assert.equal(T.monthOf(new Date('2026-10-31T23:30:00Z')), '2026-11');
  assert.equal(T.monthOf(new Date('2026-10-31T21:30:00Z')), '2026-10');
  const r = T.monthRange('2026-11');
  assert.equal(r.start.toISOString(), '2026-10-31T22:00:00.000Z');
  assert.equal(r.end.toISOString(), '2026-11-30T22:00:00.000Z');
  // July is summer time in Egypt (UTC+3)
  assert.equal(T.monthRange('2026-07').start.toISOString(), '2026-06-30T21:00:00.000Z');
  assert.equal(T.addMonths('2026-12', 1), '2027-01');
  assert.equal(T.addMonths('2027-01', -1), '2026-12');
  assert.deepEqual(T.monthsFromTo('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.equal(T.monthLabel('2026-11'), 'November 2026');
  assert.equal(T.isMonthKey('2026-13'), false);
  assert.equal(T.isMonthKey('2026-09'), true);
  assert.equal(T.utcMonthRange('2026-11').start.toISOString(), '2026-11-01T00:00:00.000Z');
  assert.equal(T.dayIn(T.dateInMonth('2026-11', 31)), '2026-11-28');
});
