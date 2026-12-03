// 💼 Item 10 (3 Dec 2026): owner page money helpers. The same examples as the server's tests
// (server/test/owner/money.test.js and ownerMath.test.js), so the screen's previews match what the server saves.
// Run: npm test in client/ (the website's own test runner).
import {
  parseMoney, parseRate, rateText, egpToUsdCents, percentOf, parsePercent, formatUsd, formatEgp,
  centsToInput, collectedShares, usdPreview, formatMoney
} from './money';
import { addMonths, monthLabel, shortMonthLabel, isMonthKey, clockText, cairoMonth, friendlyText, defaultDayFor } from './months';

test('typed amounts are read as exact cents', () => {
  expect(parseMoney('12.34')).toBe(1234);
  expect(parseMoney('0.1')).toBe(10);
  expect(parseMoney('-0.5')).toBe(-50);
  expect(parseMoney('1,250')).toBe(125000);
  expect(parseMoney('100')).toBe(10000);
  expect(parseMoney(12.34)).toBe(1234);
  expect(parseMoney('1.005')).toBe(101); // half away from zero
  expect(parseMoney('-1.005')).toBe(-101);
  expect(parseMoney('1.004')).toBe(100);
  expect(Object.is(parseMoney('-0.00'), 0)).toBe(true); // never -0
  expect(parseMoney('abc')).toBeNull();
  expect(parseMoney('1.2.3')).toBeNull();
  expect(parseMoney('')).toBeNull();
  expect(parseMoney(null)).toBeNull();
});

test('rates and EGP → USD', () => {
  expect(parseRate('50.2')).toBe(502000);
  expect(parseRate('48')).toBe(480000);
  expect(parseRate('49.1234')).toBe(491234);
  expect(parseRate('0')).toBeNull();
  expect(parseRate('-5')).toBeNull();
  expect(parseRate('49.12345')).toBeNull();
  expect(rateText(502000)).toBe('50.2');
  expect(rateText(480000)).toBe('48');
  expect(egpToUsdCents(500000, 502000)).toBe(9960);
  expect(egpToUsdCents(1, 20000)).toBe(1); // 0.5 cent → 1
  expect(egpToUsdCents(-1, 20000)).toBe(-1);
  expect(usdPreview('5,000', '50.2')).toEqual({ usdCents: 9960 });
  expect(usdPreview('', '50.2').error).toBeTruthy();
  expect(usdPreview('5000', 'abc').error).toBeTruthy();
});

test('percentages', () => {
  expect(parsePercent('10')).toBe(1000);
  expect(parsePercent('2.5')).toBe(250);
  expect(parsePercent(0)).toBe(0);
  expect(parsePercent('100')).toBe(10000);
  expect(parsePercent('101')).toBeNull();
  expect(parsePercent('-1')).toBeNull();
  expect(percentOf(10000, 1000)).toBe(1000);
  expect(percentOf(10005, 1000)).toBe(1001); // 1000.5 → 1001
  expect(percentOf(-10000, 1000)).toBe(-1000);
});

test('amounts are shown with a real minus sign', () => {
  expect(formatUsd(123456)).toBe('$1,234.56');
  expect(formatUsd(-500)).toBe('−$5.00');
  expect(formatUsd(0)).toBe('$0.00');
  expect(formatEgp(2500000)).toBe('EGP 25,000.00');
  expect(centsToInput(150000)).toBe('1500.00');
  expect(centsToInput(5)).toBe('0.05');
  expect(formatMoney(1200)).toBe('$12.00');
  expect(formatMoney(1200, 'EGP')).toBe('EGP 12.00');
  expect(formatMoney(-123456, 'EUR')).toBe('−EUR 1,234.56');
});

// Plan 4.3b: a $100 payment with a $5 PayPal fee
test('"You keep / They get" matches the table in the plan', () => {
  const pay = { grossCents: 10000, paypalFeeCents: 500 };
  const keepGet = (feeBp, paypalFeeBy) => {
    const s = collectedShares({ ...pay, feeBp, paypalFeeBy });
    return [s.myShareCents, s.theirShareCents];
  };
  expect(keepGet(1000, 'me')).toEqual([500, 9000]);
  expect(keepGet(1000, 'them')).toEqual([1000, 8500]);
  expect(keepGet(500, 'them')).toEqual([500, 9000]);
  expect(keepGet(0, 'them')).toEqual([0, 9500]);
  expect(keepGet(0, 'me')).toEqual([-500, 10000]);
});

test('months', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2026-01', -1)).toBe('2025-12');
  expect(addMonths('2026-11', -13)).toBe('2025-10');
  expect(monthLabel('2026-11')).toBe('November 2026');
  expect(shortMonthLabel('2026-11')).toBe('Nov 26');
  expect(isMonthKey('2026-13')).toBe(false);
  expect(isMonthKey('2026-02')).toBe(true);
  expect(isMonthKey(cairoMonth())).toBe(true);
  expect(friendlyText('Please close 2026-10 first (months are closed in order).')).toBe('Please close October 2026 first (months are closed in order).');
  expect(friendlyText('Paid on 2026-11-28.')).toBe('Paid on 2026-11-28.');
  expect(clockText(125000)).toBe('2:05');
  expect(clockText(-5)).toBe('0:00');
  // the date a form starts with: today in this month, else the last day of the month shown
  expect(defaultDayFor('2026-12', '2026-12-03')).toBe('2026-12-03');
  expect(defaultDayFor('2026-11', '2026-12-03')).toBe('2026-11-30');
  expect(defaultDayFor('2028-02', '2028-03-01')).toBe('2028-02-29');
  expect(defaultDayFor('2027-02', '2027-03-01')).toBe('2027-02-28');
});
