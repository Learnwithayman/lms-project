// 💼 Item 10 (3 Dec 2026): PayPal income with a FAKE PayPal (PayPal is never called in the tests).
// Subscription payments, recurring-series invoices and refunds of them are "Mine" automatically; manual invoices and
// money sent directly wait in "To sort"; bank transfers and pending payments are skipped; a second sync adds nothing;
// sorting "For someone else" keeps only my fee; the same payer's choice is suggested next time; PayPal's 403 is
// explained. 5 Dec: each payment keeps who paid (name and email), and one copied before that gets them on the next sync.
// (Needs the in-memory test database.)

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers');
const { currentMonth } = require('../../utils/owner/time');

describe('PayPal income (fake PayPal)', { skip: H.SKIP }, () => {
  let api;
  let token;
  let call;
  const fake = { rows: [], invoices: [], fail403: false, resets: 0 };
  const when = () => new Date(Date.now() - 60 * 1000).toISOString();

  const row = (id, code, value, fee, extra = {}) => ({
    transaction_info: {
      transaction_id: id,
      transaction_event_code: code,
      transaction_status: extra.status || 'S',
      transaction_initiation_date: extra.date || when(),
      transaction_amount: { currency_code: extra.currency || 'USD', value },
      ...(fee === null ? {} : { fee_amount: { currency_code: extra.currency || 'USD', value: fee } }),
      ...(extra.invoice ? { invoice_id: extra.invoice } : {}),
      ...(extra.ref ? { paypal_reference_id: extra.ref, paypal_reference_id_type: extra.refType || 'TXN' } : {})
    },
    payer_info: {
      ...(extra.payer ? { account_id: extra.payer } : {}),
      ...(extra.email ? { email_address: extra.email } : {}), // 5 Dec: who paid
      ...(extra.name ? { payer_name: extra.name } : {})
    }
  });

  before(async () => {
    const P = require('../../utils/owner/paypalIncome');
    P._setApi({
      hasKeys: () => true,
      resetToken: () => { fake.resets += 1; },
      errorText: (e) => e.message,
      listTransactions: async ({ start, end }) => {
        if (fake.fail403) {
          const e = new Error('Request failed with status code 403');
          e.response = { status: 403 };
          throw e;
        }
        const s = new Date(start);
        const e = new Date(end);
        const list = fake.rows.filter((r) => {
          const d = new Date(r.transaction_info.transaction_initiation_date);
          return d >= s && d <= e;
        });
        return { transaction_details: list, total_pages: 1 };
      },
      listInvoices: async () => ({ items: fake.invoices, total_pages: 1 })
    });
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
    fake.fail403 = false;
    fake.resets = 0;
    fake.invoices = [
      { id: 'INV2-RECU-0001', detail: { invoice_number: '0042', invoice_date: new Date().toISOString().slice(0, 10) }, recurring_Id: 'RI-TEST-1' },
      { id: 'INV2-MANU-0002', detail: { invoice_number: '0043', invoice_date: new Date().toISOString().slice(0, 10) } }
    ];
    fake.rows = [
      row('SUB1', 'T0002', '50.00', '-2.04', { ref: 'I-SUBTEST', refType: 'SUB' }),
      row('INVREC', 'T0006', '80.00', '-3.00', { invoice: '0042' }),
      row('MAN1', 'T0006', '100.00', '-5.00', { invoice: '0043', payer: 'PAYERX' }),
      row('DIR1', 'T0000', '30.00', '-1.20'),
      row('BANK1', 'T0400', '-500.00', null),
      row('PEND1', 'T0006', '70.00', '-2.50', { status: 'P' }),
      row('REF1', 'T1107', '-50.00', '1.50', { ref: 'SUB1' })
    ];
    await H.makeOwner();
    token = await H.ownerLogin(api.call);
    call = (method, path, body) => api.call(method, path, { token, body });
  });

  const byTxn = async () => {
    const r = await call('GET', `/api/owner/income?month=${currentMonth()}`);
    return Object.fromEntries(r.data.paypal.map((t) => [t.txnId, t]));
  };

  test('payments are copied and sorted; bank transfers and pending payments are skipped; a second sync adds nothing', async () => {
    const sync = await call('POST', '/api/owner/income/sync', {});
    assert.equal(sync.status, 200);
    const added = sync.data.results.reduce((a, r) => a + r.added, 0);
    assert.equal(added, 5);
    const t = await byTxn();
    assert.equal(t.SUB1.sortStatus, 'auto_mine');
    assert.equal(t.INVREC.sortStatus, 'auto_mine');
    assert.equal(t.INVREC.recurringId, 'RI-TEST-1');
    assert.equal(t.REF1.sortStatus, 'auto_mine');
    assert.equal(t.REF1.kind, 'refund');
    assert.equal(t.MAN1.sortStatus, 'to_sort');
    assert.equal(t.MAN1.sortNote, 'Manual invoice');
    assert.equal(t.DIR1.sortStatus, 'to_sort');
    assert.equal(t.DIR1.sortNote, 'Money sent directly');
    assert.equal(t.BANK1, undefined);
    assert.equal(t.PEND1, undefined);
    assert.deepEqual(t.MAN1.suggestion, { sort: null, feePercent: 10, paypalFeeBy: 'me', label: '', fromLastTime: false });

    const again = await call('POST', '/api/owner/income/sync', {});
    assert.equal(again.data.results.reduce((a, r) => a + r.added, 0), 0);

    const s = await call('GET', `/api/owner/summary?month=${currentMonth()}`);
    assert.equal(s.data.figures.paypalGrossCents, 5000 + 8000 - 5000);
    assert.equal(s.data.figures.paypalFeeCents, 204 + 300 - 150);
    assert.equal(s.data.figures.paypalNetCents, 8000 - 354);
    assert.equal(s.data.figures.toSortCount, 2);
  });

  test('"For someone else" keeps only my fee; the same payer gets the same choice next time; sorting again replaces it', async () => {
    await call('POST', '/api/owner/income/sync', {});
    let t = await byTxn();
    const others = await call('POST', `/api/owner/income/paypal/${t.MAN1.id}/sort`, { sort: 'others', feePercent: '10', paypalFeeBy: 'me', label: 'Friend' });
    assert.equal(others.status, 200);
    assert.equal(others.data.payment.collectedFor.myShareCents, 500);
    assert.equal(others.data.payment.collectedFor.theirShareCents, 9000);
    assert.equal((await call('POST', `/api/owner/income/paypal/${t.DIR1.id}/sort`, { sort: 'mine' })).status, 200);

    let s = await call('GET', `/api/owner/summary?month=${currentMonth()}`);
    assert.equal(s.data.figures.collectionFeesCents, 500);
    assert.equal(s.data.figures.paypalGrossCents, 8000 + 3000);
    assert.equal(s.data.heldForOthersCents, 9000);
    assert.equal(s.data.figures.toSortCount, 0);

    fake.rows.push(row('MAN2', 'T0006', '60.00', '-3.00', { payer: 'PAYERX' }));
    await call('POST', '/api/owner/income/sync', {});
    t = await byTxn();
    assert.deepEqual(t.MAN2.suggestion, { sort: 'others', feePercent: 10, paypalFeeBy: 'me', label: 'Friend', fromLastTime: true });

    assert.equal((await call('POST', `/api/owner/income/paypal/${t.MAN1.id}/sort`, { sort: 'mine' })).status, 200);
    s = await call('GET', `/api/owner/summary?month=${currentMonth()}`);
    assert.equal(s.data.heldForOthersCents, 0);
    assert.equal(s.data.figures.collectionFeesCents, 0);
  });

  test('5 Dec: each payment keeps who paid (name and email); one copied before that gets them on the next sync', async () => {
    fake.rows = [
      row('WHO1', 'T0000', '25.00', '-1.20', { payer: 'PAYERW', email: 'parent@example.test', name: { given_name: 'Mona', surname: 'Ali' } }),
      row('WHO2', 'T0006', '40.00', '-1.80', { payer: 'PAYERZ', email: 'office@example.test', name: { alternate_full_name: 'Zed  Company', given_name: 'Zed' } }),
      row('WHO3', 'T0000', '10.00', '-0.50')
    ];
    await call('POST', '/api/owner/income/sync', {});
    let t = await byTxn();
    assert.equal(t.WHO1.payerName, 'Mona Ali');
    assert.equal(t.WHO1.payerEmail, 'parent@example.test');
    assert.equal(t.WHO2.payerName, 'Zed Company');
    assert.equal(t.WHO2.payerEmail, 'office@example.test');
    assert.equal(t.WHO3.payerName, '');
    assert.equal(t.WHO3.payerEmail, '');

    // like the payments copied before 5 Dec: no name or email saved yet
    const PaypalTxn = require('../../models/owner/PaypalTxn');
    await PaypalTxn.updateOne({ txnId: 'WHO1' }, { payerName: '', payerEmail: '' });
    const again = await call('POST', '/api/owner/income/sync', {});
    assert.equal(again.data.results.reduce((a, r) => a + r.added, 0), 0);
    t = await byTxn();
    assert.equal(t.WHO1.payerName, 'Mona Ali');
    assert.equal(t.WHO1.payerEmail, 'parent@example.test');
    assert.equal(t.WHO1.sortStatus, 'to_sort');
  });

  test('a payment in another currency needs its USD amount when it is sorted', async () => {
    fake.rows = [row('EUR1', 'T0006', '40.00', '-1.60', { currency: 'EUR' })];
    await call('POST', '/api/owner/income/sync', {});
    const t = await byTxn();
    assert.equal(t.EUR1.sortStatus, 'to_sort');
    assert.equal((await call('POST', `/api/owner/income/paypal/${t.EUR1.id}/sort`, { sort: 'mine' })).status, 400);
    assert.equal((await call('POST', `/api/owner/income/paypal/${t.EUR1.id}/sort`, { sort: 'mine', usdGross: '43.10', usdFee: '1.72' })).status, 200);
    const s = await call('GET', `/api/owner/summary?month=${currentMonth()}`);
    assert.equal(s.data.figures.paypalGrossCents, 4310);
    assert.equal(s.data.figures.paypalFeeCents, 172);
  });

  test('when PayPal refuses (Transaction search off), the reason is shown and the token is renewed once', async () => {
    fake.fail403 = true;
    const r = await call('POST', '/api/owner/income/sync', {});
    assert.equal(r.status, 503);
    assert.equal(r.data.code, 'PAYPAL_NOT_ALLOWED');
    assert.equal(fake.resets, 1);
    const settings = await call('GET', '/api/owner/settings');
    assert.match(settings.data.incomeSyncNote, /Transaction search/);
  });

  test('the daily job does nothing before the owner account exists', async () => {
    const User = require('../../models/User');
    await User.deleteMany({ role: 'owner' });
    const { runDaily } = require('../../utils/owner/ownerCron');
    assert.deepEqual(await runDaily(), { skipped: 'no owner account' });
  });
});
