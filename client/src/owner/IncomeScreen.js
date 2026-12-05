// 💼 Item 10 (3 Dec 2026): OWNER PAGE Income screen (plan 3d, screen 4).
// - To sort first: each PayPal payment that is not sorted yet, with Mine and For someone else (my fee 10 / 5 / 0 /
//   other %, PayPal fee paid by me or them, a label, and a live "You keep · They get"), pre-filled from the same
//   payer's last choice. A payment not in USD also asks for its USD amount.
// - The month's PayPal list, with Sync now.
// - Other income (money outside PayPal): add, list, Void with a reason.
// - Held for others (all months): what is still to be paid to them, Paid to them, and Undo.
// The server checks and counts everything; the screen only shows the two previews (plan 4.3b).
// 5 Dec (Ayman chose A): each PayPal payment shows who paid (name · email, as PayPal gives it).
// 5 Dec (Ayman chose A, "Remember each payer"): the sort window's "every time" tick; a payment sorted by itself says
// so in the PayPal list, with Change.
// 6 Dec (Ayman chose A): Change under every sorted payment in an open month (was: only the ones sorted by themselves);
// the sort window then starts from how the payment is sorted now.
import React, { useState } from 'react';
import { ownerPost } from './ownerApi';
import { centsToInput, collectedShares, formatMoney, formatUsd, parseMoney, parsePercent, usdPreview } from './money';
import { cairoDay, defaultDayFor, formatDate, formatDateTime, isMonthKey, monthLabel } from './months';
import { Button, Card, Chip, Field, Modal, Money, Notice } from './ui';
import { AmountText, ClosedNotice, MoneyFields, ReasonModal, ScreenHead, ScreenState, useOwnerData } from './forms';

const FEE_CHOICES = ['10', '5', '0'];

// The fee boxes start with the payer's last choice (or 10%, PayPal fee paid by me)
const feeStart = (percent) => {
  const text = percent === undefined || percent === null ? '10' : String(percent);
  return FEE_CHOICES.includes(text) ? { choice: text, other: '' } : { choice: 'other', other: text };
};

// "You keep $X · They get $Y"
const KeepGet = ({ keep, get }) => (
  <div className="ow-keepget">
    <span>
      You keep <Money cents={keep} tone={keep < 0 ? 'red' : 'green'} />
    </span>
    <span>
      They get <Money cents={get} tone="gold" />
    </span>
  </div>
);

// My fee: 10 / 5 / 0 / other %
function FeePicker({ choice, setChoice, other, setOther, disabled }) {
  return (
    <Field label="My fee">
      <div className="ow-choice">
        {FEE_CHOICES.map((c) => (
          <button
            key={c}
            type="button"
            className={choice === c ? 'is-on' : ''}
            aria-pressed={choice === c}
            onClick={() => setChoice(c)}
            disabled={disabled}
          >
            {c}%
          </button>
        ))}
        <button
          type="button"
          className={choice === 'other' ? 'is-on' : ''}
          aria-pressed={choice === 'other'}
          onClick={() => setChoice('other')}
          disabled={disabled}
        >
          Other
        </button>
        {choice === 'other' && (
          <span className="ow-choice-other">
            <input inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="7.5" disabled={disabled} autoFocus />
            <span className="ow-muted">%</span>
          </span>
        )}
      </div>
    </Field>
  );
}

// Mine / For someone else
function SortChoice({ sort, setSort, disabled }) {
  return (
    <div className="ow-choice ow-choice-wide">
      <button type="button" className={sort === 'mine' ? 'is-on' : ''} aria-pressed={sort === 'mine'} onClick={() => setSort('mine')} disabled={disabled}>
        Mine
      </button>
      <button type="button" className={sort === 'others' ? 'is-on' : ''} aria-pressed={sort === 'others'} onClick={() => setSort('others')} disabled={disabled}>
        For someone else
      </button>
    </div>
  );
}

// ---------- sorting one PayPal payment ----------
function SortModal({ txn, initial, onClose, onSaved }) {
  const hint = txn.suggestion || {};
  // 6 Dec: Change on a payment sorted "for someone else" starts from how it is sorted now (else the payer's last choice)
  const now = txn.collectedFor && !txn.collectedFor.voided ? txn.collectedFor : null;
  const start = feeStart(now ? now.feePercent : hint.feePercent);
  const [sort, setSort] = useState(initial);
  const [choice, setChoice] = useState(start.choice);
  const [other, setOther] = useState(start.other);
  const [paypalFeeBy, setPaypalFeeBy] = useState((now ? now.paypalFeeBy : hint.paypalFeeBy) === 'them' ? 'them' : 'me');
  const [label, setLabel] = useState((now ? now.label : hint.label) || '');
  // 6 Dec: a payment in another currency that was sorted before keeps the USD amounts typed then
  const [usdGross, setUsdGross] = useState(typeof txn.usdGrossCents === 'number' ? centsToInput(Math.abs(txn.usdGrossCents)) : '');
  const [usdFee, setUsdFee] = useState(typeof txn.usdFeeCents === 'number' ? centsToInput(txn.usdFeeCents) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [everyTime, setEveryTime] = useState(!!hint.auto); // 5 Dec

  const isUsd = txn.currency === 'USD';
  const isRefund = txn.kind === 'refund';
  const feePercent = choice === 'other' ? other : choice;
  // 5 Dec: "every time" only for a USD payment from a known payer (another currency always needs its USD amount typed)
  const canEveryTime = !isRefund && isUsd && !!txn.hasPayer;

  // the USD amounts the preview works with (same sign as the PayPal amount)
  let grossCents = txn.grossCents;
  let feeCents = txn.feeCents || 0;
  if (!isUsd) {
    const g = parseMoney(usdGross);
    grossCents = g === null ? null : txn.grossCents < 0 ? -Math.abs(g) : Math.abs(g);
    feeCents = parseMoney(usdFee) || 0;
  }
  let preview = null;
  if (sort === 'others' && grossCents !== null) {
    const feeBp = isRefund ? 0 : parsePercent(feePercent);
    if (feeBp !== null) {
      preview = collectedShares({ grossCents, paypalFeeCents: feeCents, feeBp, paypalFeeBy: isRefund ? 'them' : paypalFeeBy });
    }
  }

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = { sort, label };
      if (sort === 'others' && !isRefund) {
        body.feePercent = feePercent;
        body.paypalFeeBy = paypalFeeBy;
      }
      if (!isUsd) {
        body.usdGross = usdGross;
        body.usdFee = usdFee;
      }
      if (canEveryTime) body.auto = everyTime; // 5 Dec
      const r = await ownerPost(`/income/paypal/${txn.id}/sort`, body);
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title={isRefund ? 'Sort this refund' : 'Sort this payment'}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-sort-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-sort-form" className="ow-form" onSubmit={save} noValidate>
        <div className="ow-sort-summary">
          <div>
            <strong className="ow-num">{formatMoney(txn.grossCents, txn.currency)}</strong>
            <span className="ow-muted"> on {formatDate(txn.date)}</span>
          </div>
          {payerText(txn) && <div style={WRAP}>From {payerText(txn)}</div>}
          <div className="ow-small ow-muted">
            PayPal fee {formatMoney(txn.feeCents || 0, txn.currency)} · net {formatMoney(txn.netCents, txn.currency)}
            {txn.sortNote ? ` · ${txn.sortNote}` : ''}
          </div>
        </div>

        <SortChoice sort={sort} setSort={setSort} disabled={busy} />

        {!isUsd && (
          <div className="ow-form-row">
            <Field label="USD received (gross)" hint={`It was paid in ${txn.currency}.`}>
              <input inputMode="decimal" value={usdGross} onChange={(e) => setUsdGross(e.target.value)} placeholder="0.00" disabled={busy} />
            </Field>
            <Field label="PayPal fee in USD">
              <input inputMode="decimal" value={usdFee} onChange={(e) => setUsdFee(e.target.value)} placeholder="0.00" disabled={busy} />
            </Field>
          </div>
        )}

        {sort === 'others' && (
          <>
            {isRefund ? (
              <p className="ow-small ow-muted">A refund for someone else comes out of what is held for them (no fee for you).</p>
            ) : (
              <>
                <FeePicker choice={choice} setChoice={setChoice} other={other} setOther={setOther} disabled={busy} />
                <Field label="PayPal fee paid by">
                  <div className="ow-choice">
                    <button type="button" className={paypalFeeBy === 'me' ? 'is-on' : ''} aria-pressed={paypalFeeBy === 'me'} onClick={() => setPaypalFeeBy('me')} disabled={busy}>
                      Me
                    </button>
                    <button type="button" className={paypalFeeBy === 'them' ? 'is-on' : ''} aria-pressed={paypalFeeBy === 'them'} onClick={() => setPaypalFeeBy('them')} disabled={busy}>
                      Them
                    </button>
                  </div>
                </Field>
              </>
            )}
            <Field label="Who is it for? (optional)">
              <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="For example: Sara's class" disabled={busy} />
            </Field>
            {preview && <KeepGet keep={preview.myShareCents} get={preview.theirShareCents} />}
          </>
        )}
        {sort === 'mine' && <p className="ow-small ow-muted">All of it counts as your business income.</p>}
        {canEveryTime && (
          <label className="ow-check">
            <input type="checkbox" checked={everyTime} onChange={(e) => setEveryTime(e.target.checked)} disabled={busy} />
            <span>Do this every time for this payer (their next payments sort themselves)</span>
          </label>
        )}
        {now ? (
          <p className="ow-small ow-muted">Filled in from how it is sorted now.</p>
        ) : (
          hint.fromLastTime && <p className="ow-small ow-muted">Filled in from this payer&apos;s last choice.</p>
        )}
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---------- other income ----------
function OtherIncomeModal({ month, lastRate, onClose, onSaved }) {
  const [date, setDate] = useState(defaultDayFor(month));
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState(lastRate || '');
  const [note, setNote] = useState('');
  const [sort, setSort] = useState('mine');
  const [choice, setChoice] = useState('10');
  const [other, setOther] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const feePercent = choice === 'other' ? other : choice;
  const usdCents = currency === 'EGP' ? usdPreview(amount, rate).usdCents : parseMoney(amount);
  const feeBp = parsePercent(feePercent);
  const preview = sort === 'others' && usdCents > 0 && feeBp !== null ? collectedShares({ grossCents: usdCents, paypalFeeCents: 0, feeBp, paypalFeeBy: 'me' }) : null;
  const dateMonth = String(date || '').slice(0, 7);

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = { date, amount, currency, rate: currency === 'EGP' ? rate : '', note, sort };
      if (sort === 'others') {
        body.feePercent = feePercent;
        body.label = label;
      }
      const r = await ownerPost('/income/other', body);
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Add other income"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-other-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-other-form" className="ow-form" onSubmit={save} noValidate>
        <p className="ow-small ow-muted">Money that did not come through PayPal (bank, cash…).</p>
        <Field label="Date" hint={isMonthKey(dateMonth) ? `Counted in ${monthLabel(dateMonth)}.` : ''}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} />
        </Field>
        <MoneyFields
          amount={amount}
          setAmount={setAmount}
          currency={currency}
          setCurrency={setCurrency}
          rate={rate}
          setRate={setRate}
          disabled={busy}
          autoFocus
        />
        <Field label="Note">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="For example: cash for 4 classes" disabled={busy} />
        </Field>
        <SortChoice sort={sort} setSort={setSort} disabled={busy} />
        {sort === 'others' && (
          <>
            <FeePicker choice={choice} setChoice={setChoice} other={other} setOther={setOther} disabled={busy} />
            <Field label="Who is it for? (optional)">
              <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} disabled={busy} />
            </Field>
            {preview && <KeepGet keep={preview.myShareCents} get={preview.theirShareCents} />}
          </>
        )}
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---------- paid to them ----------
function PaidOutModal({ item, onClose, onSaved }) {
  const [amount, setAmount] = useState(centsToInput(item.leftCents));
  const [date, setDate] = useState(cairoDay());
  const [method, setMethod] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost(`/held/${item.id}/paid-out`, { amount, date, method, note });
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Paid to them"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-paidout-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-paidout-form" className="ow-form" onSubmit={save} noValidate>
        <p className="ow-small ow-muted">
          {item.label || 'Money held for someone else'} · left to pay <Money cents={item.leftCents} />
        </p>
        <div className="ow-form-row">
          <Field label="Amount (USD)">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={busy} autoFocus />
          </Field>
          <Field label="Paid on">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} />
          </Field>
        </div>
        <Field label="How (optional)">
          <input value={method} onChange={(e) => setMethod(e.target.value)} maxLength={60} placeholder="For example: bank transfer" disabled={busy} />
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={busy} />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

const sortChip = (t) => {
  if (t.sortStatus === 'auto_mine') return <Chip tone="green">Mine (automatic)</Chip>;
  if (t.sortStatus === 'mine') return <Chip tone="green">Mine</Chip>;
  if (t.sortStatus === 'others') return <Chip tone="gold">For someone else</Chip>;
  return <Chip tone="gold">To sort</Chip>;
};

const kindText = (t) => (t.kind === 'refund' ? 'Refund' : 'Payment');
// 5 Dec: who paid, as PayPal gives it ('' when PayPal gave nothing)
const payerText = (t) => [t.payerName, t.payerEmail].filter(Boolean).join(' · ');
const WRAP = { overflowWrap: 'anywhere' }; // a long email must not widen the page on a phone

// ---------- the screen ----------
export default function IncomeScreen({ month, notify, go, reloadSettings }) {
  const income = useOwnerData('/income', { month });
  const held = useOwnerData('/held');
  const [dialog, setDialog] = useState(null); // { type, ... }
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [showPaid, setShowPaid] = useState(false);

  const saved = (message) => {
    setDialog(null);
    notify(message);
    income.reload();
    held.reload();
    reloadSettings();
  };

  const sync = async () => {
    setSyncing(true);
    setSyncError('');
    try {
      const r = await ownerPost('/income/sync', { month });
      notify(r.note || 'Synced.');
      income.reload();
      reloadSettings();
    } catch (e) {
      setSyncError(e.message);
    }
    setSyncing(false);
  };

  if (!income.data) return <ScreenState error={income.error} onRetry={income.reload} />;

  const d = income.data;
  const closed = d.closed;
  const paypal = d.paypal || [];
  const toSort = paypal.filter((t) => t.sortStatus === 'to_sort');
  const other = d.other || [];
  const heldItems = (held.data && held.data.items) || [];
  const openHeld = heldItems.filter((i) => i.leftCents > 0);
  const paidHeld = heldItems.filter((i) => i.leftCents <= 0).reverse();

  return (
    <>
      <ScreenHead eyebrow={monthLabel(month)} title="Income" chip={closed ? <Chip tone="gold">Closed</Chip> : null}>
        <Button onClick={sync} disabled={syncing}>
          {syncing ? 'Syncing…' : 'Sync now'}
        </Button>
        <Button kind="primary" onClick={() => setDialog({ type: 'other' })} disabled={closed}>
          Add other income
        </Button>
      </ScreenHead>

      <p className="ow-small ow-muted">
        {d.syncedAt ? `PayPal synced ${formatDateTime(d.syncedAt)}.` : 'PayPal not synced yet.'} {d.syncNote || ''} PayPal can take up to 3
        hours to show a new payment.
      </p>
      {syncError && <Notice tone="red">{syncError}</Notice>}
      {closed && <ClosedNotice month={month} go={go} />}

      {toSort.length > 0 && (
        <Card title={`To sort · ${toSort.length}`} className="ow-card-gold">
          <div className="ow-list">
            {toSort.map((t) => {
              const hint = t.suggestion || {};
              return (
                <div key={t.id} className="ow-item">
                  <div className="ow-item-main">
                    <div className="ow-item-title">
                      <strong className={`ow-num${t.grossCents < 0 ? ' ow-red' : ''}`}>{formatMoney(t.grossCents, t.currency)}</strong>
                      <span className="ow-muted">
                        {' '}
                        {kindText(t).toLowerCase()} on {formatDate(t.date)}
                      </span>
                      {t.lateForClosedMonth && (
                        <>
                          {' '}
                          <Chip tone="gold">Arrived late</Chip>
                        </>
                      )}
                    </div>
                    {payerText(t) && <div style={WRAP}>From {payerText(t)}</div>}
                    <div className="ow-small ow-muted">
                      PayPal fee {formatMoney(t.feeCents || 0, t.currency)} · net {formatMoney(t.netCents, t.currency)}
                      {t.sortNote ? ` · ${t.sortNote}` : ''}
                    </div>
                    {hint.fromLastTime && (
                      <div className="ow-small ow-muted">
                        Last time this payer:{' '}
                        {hint.sort === 'others'
                          ? `for someone else · ${hint.feePercent}% · PayPal fee paid by ${hint.paypalFeeBy === 'them' ? 'them' : 'me'}${hint.label ? ` · ${hint.label}` : ''}`
                          : 'mine'}
                      </div>
                    )}
                  </div>
                  <div className="ow-item-actions">
                    <Button onClick={() => setDialog({ type: 'sort', txn: t, initial: 'mine' })} disabled={closed}>
                      Mine
                    </Button>
                    <Button kind="primary" onClick={() => setDialog({ type: 'sort', txn: t, initial: 'others' })} disabled={closed}>
                      For someone else
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card title={`PayPal in ${monthLabel(month)}`}>
        {paypal.length === 0 ? (
          <div className="ow-empty">No PayPal payments copied for this month yet.</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>What</th>
                  <th className="num">Gross</th>
                  <th className="num">PayPal fee</th>
                  <th className="num">Net</th>
                  <th>Counted as</th>
                </tr>
              </thead>
              <tbody>
                {paypal.map((t) => (
                  <tr key={t.id}>
                    <td className="ow-nowrap" data-label="Date">{formatDate(t.date)}</td>
                    <td data-label="What">
                      {kindText(t)}
                      {payerText(t) && <div className="ow-small" style={WRAP}>{payerText(t)}</div>}
                      {t.sortNote && <div className="ow-small ow-muted">{t.sortNote}</div>}
                    </td>
                    <td className={`num${t.grossCents < 0 ? ' ow-red' : ''}`} data-label="Gross">
                      {formatMoney(t.grossCents, t.currency)}
                      {t.currency !== 'USD' && t.usdGrossCents !== null && t.usdGrossCents !== undefined && (
                        <div className="ow-small ow-muted">= {formatUsd(t.usdGrossCents)}</div>
                      )}
                    </td>
                    <td className="num ow-muted" data-label="PayPal fee">
                      {formatMoney(t.feeCents || 0, t.currency)}
                    </td>
                    <td className="num" data-label="Net">
                      {formatMoney(t.netCents, t.currency)}
                    </td>
                    <td data-label="Counted as">
                      {sortChip(t)}
                      {t.lateForClosedMonth && (
                        <>
                          {' '}
                          <Chip tone="gold">Arrived late</Chip>
                        </>
                      )}
                      {t.collectedFor && (
                        <div className="ow-small ow-muted">
                          {t.collectedFor.label ? `${t.collectedFor.label} · ` : ''}
                          you keep {formatUsd(t.collectedFor.myShareCents)} · they get {formatUsd(t.collectedFor.theirShareCents)}
                        </div>
                      )}
                      {t.autoSorted && <div className="ow-small ow-muted">Sorted by itself (your choice for this payer)</div>}
                      {/* 6 Dec (Ayman chose A): any sorted payment can be changed (was: only the ones sorted by themselves) */}
                      {!closed && t.sortStatus !== 'to_sort' && (
                        <div className="ow-small">
                          <Button kind="link" onClick={() => setDialog({ type: 'sort', txn: t, initial: t.sortStatus === 'others' ? 'others' : 'mine' })}>
                            Change
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Other income">
        {other.length === 0 ? (
          <div className="ow-empty">No other income in {monthLabel(month)}.</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Note</th>
                  <th className="num">Amount</th>
                  <th>Counted as</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {other.map((o) => (
                  <tr key={o.id} className={o.voided ? 'ow-voided' : ''}>
                    <td className="ow-nowrap" data-label="Date">{formatDate(o.date)}</td>
                    <td data-label="Note">
                      {o.note || <span className="ow-muted">—</span>}
                      {o.voided && <div className="ow-small ow-muted">Voided: {o.voidReason}</div>}
                    </td>
                    <td className="num" data-label="Amount">
                      <AmountText item={o} />
                    </td>
                    <td data-label="Counted as">
                      {o.sort === 'others' ? <Chip tone="gold">For someone else</Chip> : <Chip tone="green">Mine</Chip>}
                      {o.collectedFor && (
                        <div className="ow-small ow-muted">
                          {o.collectedFor.label ? `${o.collectedFor.label} · ` : ''}
                          you keep {formatUsd(o.collectedFor.myShareCents)} · they get {formatUsd(o.collectedFor.theirShareCents)}
                        </div>
                      )}
                    </td>
                    <td className="ow-cell-actions">
                      {!o.voided && !closed && (
                        <Button kind="danger" onClick={() => setDialog({ type: 'void-other', item: o })}>
                          Void
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Held for others · all months"
        aside={held.data ? <span className="ow-small ow-muted">Still to pay out <Money cents={held.data.leftCents} tone="gold" /></span> : null}
      >
        {!held.data ? (
          <ScreenState error={held.error} onRetry={held.reload} />
        ) : openHeld.length === 0 ? (
          <div className="ow-empty">Nothing is waiting to be paid to anyone.</div>
        ) : (
          <div className="ow-list">
            {openHeld.map((i) => (
              <HeldItem key={i.id} item={i} onPay={() => setDialog({ type: 'paid-out', item: i })} onUndo={(p) => setDialog({ type: 'undo', item: i, pay: p })} />
            ))}
          </div>
        )}
        {paidHeld.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Button kind="link" onClick={() => setShowPaid((v) => !v)}>
              {showPaid ? 'Hide the ones paid in full' : `Show the ones paid in full (${paidHeld.length})`}
            </Button>
            {showPaid && (
              <div className="ow-list" style={{ marginTop: 10 }}>
                {paidHeld.map((i) => (
                  <HeldItem key={i.id} item={i} onUndo={(p) => setDialog({ type: 'undo', item: i, pay: p })} />
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {dialog && dialog.type === 'sort' && (
        <SortModal txn={dialog.txn} initial={dialog.initial} onClose={() => setDialog(null)} onSaved={saved} />
      )}
      {dialog && dialog.type === 'other' && (
        <OtherIncomeModal month={month} lastRate={d.lastRate} onClose={() => setDialog(null)} onSaved={saved} />
      )}
      {dialog && dialog.type === 'void-other' && (
        <ReasonModal
          title="Void this income?"
          intro={`${formatUsd(dialog.item.usdCents)} on ${formatDate(dialog.item.date)}${dialog.item.note ? ` · ${dialog.item.note}` : ''}. It stays in the list, crossed out.`}
          onConfirm={async (reason) => (await ownerPost(`/income/other/${dialog.item.id}/void`, { reason })).message}
          onClose={() => setDialog(null)}
          onDone={saved}
        />
      )}
      {dialog && dialog.type === 'paid-out' && <PaidOutModal item={dialog.item} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog && dialog.type === 'undo' && (
        <ReasonModal
          title="Undo this payment to them?"
          intro={`${formatUsd(dialog.pay.amountCents)} paid on ${formatDate(dialog.pay.date)}. It is kept in the owner log.`}
          actionLabel="Undo"
          busyLabel="Undoing…"
          onConfirm={async (reason) => (await ownerPost(`/held/${dialog.item.id}/paid-out/${dialog.pay._id}/undo`, { reason })).message}
          onClose={() => setDialog(null)}
          onDone={saved}
        />
      )}
    </>
  );
}

// One person's money held for them: their share, what was paid, what is left, and each payment to them
function HeldItem({ item, onPay, onUndo }) {
  return (
    <div className="ow-item">
      <div className="ow-item-main">
        <div className="ow-item-title">
          <strong>{item.label || 'Someone else'}</strong>
          <span className="ow-muted">
            {' '}
            · {monthLabel(item.month)} · {item.source === 'paypal' ? 'PayPal' : 'Other income'}
          </span>
        </div>
        <div className="ow-small ow-muted">
          Collected <span className="ow-num">{formatUsd(item.grossCents)}</span> · {item.feeBp / 100}%
          {item.source === 'paypal' ? ` · PayPal fee paid by ${item.paypalFeeBy === 'them' ? 'them' : 'me'}` : ''} · their share{' '}
          <span className="ow-num">{formatUsd(item.theirShareCents)}</span>
        </div>
        {(item.paidOut || []).map((p) => (
          <div key={p._id} className="ow-small ow-paid-line">
            Paid <span className="ow-num">{formatUsd(p.amountCents)}</span> on {formatDate(p.date)}
            {p.method ? ` · ${p.method}` : ''}
            {p.note ? ` · ${p.note}` : ''}{' '}
            <Button kind="link" onClick={() => onUndo(p)}>
              Undo
            </Button>
          </div>
        ))}
      </div>
      <div className="ow-item-actions">
        <div className="ow-item-amount">
          <span className="ow-small ow-muted">Left</span>
          <Money cents={item.leftCents} tone={item.leftCents > 0 ? 'gold' : 'muted'} />
        </div>
        {onPay && item.leftCents > 0 && (
          <Button kind="primary" onClick={onPay}>
            Paid to them
          </Button>
        )}
      </div>
    </div>
  );
}
