// 💼 Item 10: money helpers (no database)
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../utils/owner/money');

test('parseMoney reads text digit by digit (no floating point)', () => {
  assert.equal(M.parseMoney('12.34'), 1234);
  assert.equal(M.parseMoney('0.1'), 10);
  assert.equal(M.parseMoney('-0.5'), -50);
  assert.equal(M.parseMoney('1,250'), 125000);
  assert.equal(M.parseMoney('100'), 10000);
  assert.equal(M.parseMoney(12.34), 1234);
  assert.equal(M.parseMoney('1.005'), 101);   // half away from zero
  assert.equal(M.parseMoney('-1.005'), -101);
  assert.equal(M.parseMoney('1.004'), 100);
  assert.equal(M.parseMoney('-0.00'), 0);
  assert.ok(Object.is(M.parseMoney('-0.00'), 0)); // never -0
  assert.equal(M.parseMoney('abc'), null);
  assert.equal(M.parseMoney('1.2.3'), null);
  assert.equal(M.parseMoney(''), null);
  assert.equal(M.parseMoney(null), null);
});

test('centsFromNumber converts old decimal payroll amounts carefully', () => {
  assert.equal(M.centsFromNumber(548.75), 54875);
  assert.equal(M.centsFromNumber(71), 7100);
  assert.equal(M.centsFromNumber(71.005), 7101);
  assert.equal(M.centsFromNumber(0.1 + 0.2), 30);
  assert.equal(M.centsFromNumber('117.5'), 11750);
  assert.equal(M.centsFromNumber(undefined), 0);
  assert.equal(M.centsFromNumber(NaN), 0);
});

test('rates are whole numbers (rate × 10,000) and conversions round correctly', () => {
  assert.equal(M.parseRate('50.2'), 502000);
  assert.equal(M.parseRate('48'), 480000);
  assert.equal(M.parseRate('49.1234'), 491234);
  assert.equal(M.parseRate('0'), null);
  assert.equal(M.parseRate('-5'), null);
  assert.equal(M.parseRate('49.12345'), null);
  assert.equal(M.rateText(502000), '50.2');
  assert.equal(M.rateText(480000), '48');
  // 5,000 EGP at 50.2 = $99.60 (99.6016 rounded)
  assert.equal(M.egpToUsdCents(500000, 502000), 9960);
  // $4,500 at 50.2 = 225,900 EGP
  assert.equal(M.usdToEgpCents(450000, 502000), 22590000);
  // half cent rounds away from zero
  assert.equal(M.egpToUsdCents(1, 20000), 1);   // 0.5 cent → 1
  assert.equal(M.egpToUsdCents(-1, 20000), -1);
});

test('percentages', () => {
  assert.equal(M.parsePercent('10'), 1000);
  assert.equal(M.parsePercent('2.5'), 250);
  assert.equal(M.parsePercent(0), 0);
  assert.equal(M.parsePercent('100'), 10000);
  assert.equal(M.parsePercent('101'), null);
  assert.equal(M.parsePercent('-1'), null);
  assert.equal(M.percentOf(10000, 1000), 1000);
  assert.equal(M.percentOf(10005, 1000), 1001);   // 1000.5 → 1001
  assert.equal(M.percentOf(-10000, 1000), -1000);
});

test('formatUsd', () => {
  assert.equal(M.formatUsd(123456), '$1,234.56');
  assert.equal(M.formatUsd(-500), '-$5.00');
  assert.equal(M.formatUsd(0), '$0.00');
});
