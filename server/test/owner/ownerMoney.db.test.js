// 💼 Item 10 (3 Dec 2026): the Owner Dashboard money routes: Settings, expenses (USD / EGP, void, recurring), other
// income ("Mine" / "For someone else"), money held for others, teacher payroll (without Ayman's own teacher account),
// owner's pay never below zero (Q5), and closing / reopening a month. (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { currentMonth, addMonths, dayIn, monthLabel, dateInMonth } = require('../../utils/owner/time');

const cur = currentMonth();
const prev = addMonths(cur, -1);
const today = dayIn(new Date());

describe('owner money routes', { skip: H.SKIP }, () => {
  let api;
  let token;
  let call;

  before(async () => {
    api = await H.serve();
    await H.startDb();
  });
  after(async () => {
    await api.close();
    await H.stopDb();
  });
  beforeEach(async () => {
    await H.clearDb();
    H.sent.length = 0;
    await H.makeOwner();
    token = await H.ownerLogin(api.call);
    call = (method, path, body) => api.call(method, path, { token, body });
  });

  const setUp = (extra = {}) => call('PUT', '/api/owner/settings', { ownerPay: '1500', bufferStart: '600', startMonth: prev, ...extra });

  test('Settings keep the fixed pay, the starting buffer and the start month', async () => {
    const r = await setUp();
    assert.equal(r.status, 200);
    assert.equal(r.data.ownerPayCents, 150000);
    assert.equal(r.data.bufferStartCents, 60000);
    assert.equal(r.data.startMonth, prev);
    assert.equal((await call('PUT', '/api/owner/settings', { startMonth: addMonths(cur, 1) })).status, 400);
    assert.equal((await call('PUT', '/api/owner/settings', { ownerPay: 'abc' })).status, 400);
  });

  test('expenses in USD and in EGP with the rate; a void needs a reason', async () => {
    const usd = await call('POST', '/api/owner/expenses', { date: today, category: 'Marketing', amount: '100', note: 'Ads' });
    assert.equal(usd.status, 201);
    assert.equal(usd.data.expense.usdCents, 10000);
    const egp = await call('POST', '/api/owner/expenses', { date: today, category: 'Phone and internet', amount: '5020', currency: 'EGP', rate: '50.2' });
    assert.equal(egp.status, 201);
    assert.equal(egp.data.expense.amountCents, 502000);
    assert.equal(egp.data.expense.usdCents, 10000);
    assert.equal(egp.data.expense.rate, '50.2');
    assert.equal((await call('POST', '/api/owner/expenses', { date: today, category: 'Not a category', amount: '5' })).status, 400);
    assert.equal((await call('POST', '/api/owner/expenses', { date: today, amount: '5', currency: 'EGP' })).status, 400);
    assert.equal((await call('POST', '/api/owner/expenses', { date: `${addMonths(cur, 1)}-10`, amount: '5' })).status, 400);

    let list = await call('GET', `/api/owner/expenses?month=${cur}`);
    assert.equal(list.data.totalCents, 20000);
    assert.equal(list.data.lastRate, '50.2');
    assert.equal((await call('POST', `/api/owner/expenses/${usd.data.expense.id}/void`, {})).status, 400);
    assert.equal((await call('POST', `/api/owner/expenses/${usd.data.expense.id}/void`, { reason: 'Typed twice' })).status, 200);
    list = await call('GET', `/api/owner/expenses?month=${cur}`);
    assert.equal(list.data.totalCents, 10000);
    assert.equal(list.data.items.find((e) => e.id === usd.data.expense.id).voided, true);
  });

  test('a recurring expense is copied once a month, and a voided copy is not made again', async () => {
    const r = await call('POST', '/api/owner/recurring', { category: 'Software and tools', amount: '20', dayOfMonth: 3 });
    assert.equal(r.status, 201);
    const copies = async () => (await call('GET', `/api/owner/expenses?month=${cur}`)).data.items.filter((e) => e.recurringId === r.data.rule.id);
    assert.equal((await copies()).length, 1);
    assert.equal((await copies()).length, 1);
    const copy = (await copies())[0];
    await call('POST', `/api/owner/expenses/${copy.id}/void`, { reason: 'Not this month' });
    const after = await copies();
    assert.equal(after.length, 1);
    assert.equal(after[0].voided, true);
    const changed = await call('PUT', `/api/owner/recurring/${r.data.rule.id}`, { amount: '25' });
    assert.equal(changed.status, 200);
    assert.equal(changed.data.rule.amountCents, 2500);
  });

  test('other income: "Mine" counts as income; "For someone else" counts only my fee and holds the rest', async () => {
    assert.equal((await call('POST', '/api/owner/income/other', { date: today, amount: '100', sort: 'mine' })).status, 201);
    const o = await call('POST', '/api/owner/income/other', { date: today, amount: '200', sort: 'others', feePercent: '10', label: 'Friend' });
    assert.equal(o.status, 201);
    assert.equal(o.data.income.collectedFor.myShareCents, 2000);
    assert.equal(o.data.income.collectedFor.theirShareCents, 18000);
    let s = await call('GET', `/api/owner/summary?month=${cur}`);
    assert.equal(s.data.figures.otherIncomeCents, 10000);
    assert.equal(s.data.figures.collectionFeesCents, 2000);
    assert.equal(s.data.heldForOthersCents, 18000);

    const held = await call('GET', '/api/owner/held');
    assert.equal(held.data.items.length, 1);
    const id = held.data.items[0].id;
    assert.equal((await call('POST', `/api/owner/held/${id}/paid-out`, { amount: '200' })).status, 400);
    const paid = await call('POST', `/api/owner/held/${id}/paid-out`, { amount: '180', method: 'Cash' });
    assert.equal(paid.status, 200);
    assert.equal(paid.data.leftCents, 0);
    s = await call('GET', `/api/owner/summary?month=${cur}`);
    assert.equal(s.data.heldForOthersCents, 0);
    assert.equal((await call('POST', `/api/owner/income/other/${o.data.income.id}/void`, { reason: 'Mistake' })).status, 409, 'paid out already');
  });

  test("owner's pay never goes below zero without a confirm (Q5: $1,500 pay, $400 profit, $600 buffer → $1,000)", async () => {
    assert.equal((await call('POST', '/api/owner/payouts', { kind: 'owner_pay', amount: '100' })).data.code, 'NO_BUFFER');
    await setUp();
    await call('POST', '/api/owner/income/other', { date: `${prev}-15`, amount: '400', sort: 'mine' });
    let s = await call('GET', `/api/owner/summary?month=${prev}`);
    assert.equal(s.data.figures.profitCents, 40000);
    assert.equal(s.data.buffer.availableCents, 100000);
    assert.equal(s.data.buffer.suggestedPayCents, 100000);

    const over = await call('POST', '/api/owner/payouts', { kind: 'owner_pay', month: prev, amount: '1500' });
    assert.equal(over.status, 409);
    assert.equal(over.data.code, 'OVER_AVAILABLE');
    assert.equal(over.data.data.availableCents, 100000);
    const forced = await call('POST', '/api/owner/payouts', { kind: 'owner_pay', month: prev, amount: '1500', confirmOver: true });
    assert.equal(forced.status, 201);
    assert.equal(forced.data.payout.overAvailable, true);
    assert.equal(forced.data.payout.delivery.status, 'not_sent');

    s = await call('GET', `/api/owner/summary?month=${prev}`);
    assert.equal(s.data.buffer.endCents, -50000);
    assert.equal(s.data.buffer.belowZero, true);
    assert.ok(s.data.notes.some((n) => n.includes('above what was available')));
    const now = await call('GET', `/api/owner/summary?month=${cur}`);
    assert.equal(now.data.buffer.startCents, -50000);
    assert.equal(now.data.buffer.suggestedPayCents, 0);
    assert.equal((await call('POST', '/api/owner/payouts', { kind: 'bonus', amount: '1' })).status, 409);
  });

  test('a month closes only when finished and sorted, in order; a closed month cannot be changed; reopen needs a reason', async () => {
    const PaypalTxn = require('../../models/owner/PaypalTxn');
    await setUp();
    const t = await PaypalTxn.create({
      txnId: 'TEST-1', date: dateInMonth(prev, 10), month: prev, kind: 'payment', currency: 'USD',
      grossCents: 10000, feeCents: 500, netCents: 9500, sortStatus: 'to_sort'
    });
    assert.equal((await call('POST', `/api/owner/months/${cur}/close`)).status, 400);
    const blocked = await call('POST', `/api/owner/months/${prev}/close`);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.data.code, 'TO_SORT');
    assert.equal((await call('POST', `/api/owner/income/paypal/${t._id}/sort`, { sort: 'mine' })).status, 200);

    const closed = await call('POST', `/api/owner/months/${prev}/close`);
    assert.equal(closed.status, 200);
    assert.equal(closed.data.numbers.paypalNetCents, 9500);
    assert.equal(closed.data.numbers.bufferStartCents, 60000);
    assert.equal(closed.data.numbers.bufferEndCents, 69500);

    const change = await call('POST', '/api/owner/expenses', { date: `${prev}-12`, amount: '10' });
    assert.equal(change.status, 409);
    assert.equal(change.data.code, 'MONTH_CLOSED');
    assert.equal((await call('POST', `/api/owner/income/paypal/${t._id}/sort`, { sort: 'others' })).status, 409);
    const s = await call('GET', `/api/owner/summary?month=${prev}`);
    assert.equal(s.data.closed, true);
    assert.equal(s.data.buffer.endCents, 69500);

    assert.equal((await call('POST', `/api/owner/months/${prev}/reopen`, {})).status, 400);
    assert.equal((await call('POST', `/api/owner/months/${prev}/reopen`, { reason: 'Forgot a bill' })).status, 200);
    assert.equal((await call('POST', '/api/owner/expenses', { date: `${prev}-12`, amount: '10' })).status, 201);
  });

  test('months are closed in order from the start month', async () => {
    const prev2 = addMonths(cur, -2);
    await setUp({ startMonth: prev2 });
    const r = await call('POST', `/api/owner/months/${prev}/close`);
    assert.equal(r.status, 409);
    assert.equal(r.data.code, 'EARLIER_OPEN');
    assert.equal((await call('POST', `/api/owner/months/${prev2}/close`)).status, 200);
    assert.equal((await call('POST', `/api/owner/months/${prev}/close`)).status, 200);
    const reopenOld = await call('POST', `/api/owner/months/${prev2}/reopen`, { reason: 'Check' });
    assert.equal(reopenOld.data.code, 'LATER_CLOSED');
  });

  test("teacher payroll leaves out Ayman's own teacher account; payments count as paid", async () => {
    const PayrollHistory = require('../../models/PayrollHistory');
    const ayman = await H.makeUser({ name: 'Ayman', email: 'ayman-teacher@test.local', role: 'teacher' });
    const sara = await H.makeUser({ name: 'Sara', email: 'sara@test.local', role: 'teacher', hourlyRate: 5 });
    const year = Number(prev.slice(0, 4));
    await PayrollHistory.create({ month: monthLabel(prev), year, teacherId: sara._id, name: 'Sara', totalHours: 20.1, finalEarnings: 100.5 });
    await PayrollHistory.create({ month: monthLabel(prev), year, teacherId: ayman._id, name: 'Ayman', totalHours: 30, finalEarnings: 90 });

    const p = await call('GET', `/api/owner/payroll?month=${prev}`);
    assert.equal(p.status, 200);
    assert.deepEqual(p.data.teachers.map((t) => t.name), ['Sara']);
    assert.equal(p.data.owedCents, 10050);
    assert.equal(p.data.myTeaching.name, 'Ayman');
    assert.equal(p.data.myTeaching.hours, 30);

    assert.equal((await call('POST', '/api/owner/payroll/payments', { teacherId: String(ayman._id), month: prev, amount: '90' })).status, 400);
    const paid = await call('POST', '/api/owner/payroll/payments', { teacherId: String(sara._id), month: prev, amount: '50', method: 'InstaPay' });
    assert.equal(paid.status, 201);
    assert.equal(paid.data.row.outstandingCents, 5050);
    const s = await call('GET', `/api/owner/summary?month=${prev}`);
    assert.equal(s.data.figures.payrollOwedCents, 10050);
    assert.equal((await call('POST', `/api/owner/payroll/payments/${paid.data.payment.id}/void`, { reason: 'Wrong amount' })).status, 200);
    assert.equal((await call('GET', `/api/owner/payroll?month=${prev}`)).data.paidCents, 0);
  });

  test('every change is written in the owner log', async () => {
    await setUp();
    await call('POST', '/api/owner/expenses', { date: today, amount: '12' });
    const log = await call('GET', '/api/owner/audit');
    const actions = log.data.items.map((a) => a.action);
    assert.ok(actions.includes('login'));
    assert.ok(actions.includes('settings-changed'));
    assert.ok(actions.includes('expense-added'));
  });
});
