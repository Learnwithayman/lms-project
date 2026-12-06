// 💼 Item 10 (3 Dec 2026): OWNER PAGE month view (Overview).
// Everything comes from GET /api/owner/summary: the server does all the counting.
// - Notes at the top (payments to sort, late PayPal payments, pay above what was available, buffer below zero,
//   teacher pay still to pay).
// - Net profit, the buffer, owner's pay and bonus (Record owner's pay / Record bonus: never below zero without the
//   "Record anyway" tick, plan Q5), income, expenses and payroll.
// - Close a finished month (its numbers are frozen) or Reopen it (with a reason).
// - The two charts for the last 12 months (OverviewCharts.js).
import React, { useCallback, useEffect, useState } from 'react';
import { ownerGet, ownerPost } from './ownerApi';
import { centsToInput, formatUsd } from './money';
import { cairoDay, formatDate, monthLabel } from './months';
import { Button, Card, Chip, Field, Loading, Modal, Money, Notice, Row } from './ui';
import OverviewCharts from './OverviewCharts';

const KIND_LABEL = { owner_pay: "Owner's pay", bonus: 'Bonus' };

const deliveryChip = (p) => {
  if (p.voided) return <Chip>Voided</Chip>;
  const s = p.delivery ? p.delivery.status : 'not_sent';
  if (s === 'delivered') return <Chip tone="green">Delivered</Chip>;
  if (s === 'failed') return <Chip tone="red">Failed</Chip>;
  if (s === 'waiting') return <Chip tone="gold">Sending</Chip>;
  return <Chip>Not sent yet</Chip>;
};

// ---------- Record owner's pay / bonus ----------
function RecordPayoutModal({ kind, month, suggestedCents, onClose, onSaved, go }) {
  const [amount, setAmount] = useState(kind === 'owner_pay' && suggestedCents > 0 ? centsToInput(suggestedCents) : '');
  const [date, setDate] = useState(cairoDay());
  const [note, setNote] = useState('');
  const [over, setOver] = useState(null); // the server's "only $X is available" answer
  const [confirmOver, setConfirmOver] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await ownerPost('/payouts', { kind, month, amount, date, note, confirmOver: !!(over && confirmOver) });
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      if (err.code === 'OVER_AVAILABLE') {
        setOver({ message: err.message, ...(err.data || {}) });
        setConfirmOver(false);
      } else {
        setError(err);
      }
    }
    setBusy(false);
  };

  return (
    <Modal
      title={`Record ${kind === 'bonus' ? 'a bonus' : "owner's pay"}`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-payout-form" disabled={busy || (over && !confirmOver)}>
            {busy ? 'Saving…' : over ? 'Record anyway' : 'Record'}
          </Button>
        </>
      }
    >
      <form id="ow-payout-form" className="ow-form" onSubmit={save} noValidate>
        <p className="ow-muted ow-small">For {monthLabel(month)}. In USD.</p>
        <div className="ow-form-row">
          <Field label="Amount (USD)">
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setOver(null);
              }}
              placeholder="0.00"
              disabled={busy}
              autoFocus
            />
          </Field>
          <Field label="Paid on">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={busy} />
        </Field>
        {over && (
          <>
            <Notice tone="red">{over.message}</Notice>
            <label className="ow-check">
              <input type="checkbox" checked={confirmOver} onChange={(e) => setConfirmOver(e.target.checked)} disabled={busy} />
              <span>
                Record anyway. The buffer goes below zero by{' '}
                <strong className="ow-num">{formatUsd(over.overByCents || 0)}</strong> and the month is flagged.
              </span>
            </label>
          </>
        )}
        {error && (
          <Notice tone="red">
            {error.message}
            {error.code === 'NO_BUFFER' && (
              <>
                {' '}
                <Button kind="link" onClick={() => go({ view: 'settings' })}>
                  Open Settings
                </Button>
              </>
            )}
          </Notice>
        )}
      </form>
    </Modal>
  );
}

// ---------- Close / Reopen ----------
function CloseMonthModal({ month, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost(`/months/${month}/close`);
      onSaved(r.message || 'Closed.');
      return;
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  return (
    <Modal
      title={`Close ${monthLabel(month)}?`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" onClick={close} disabled={busy}>
            {busy ? 'Closing…' : 'Close the month'}
          </Button>
        </>
      }
    >
      <div className="ow-form">
        <p>Its numbers are frozen as they are now, and the next month's buffer starts from them.</p>
        <p className="ow-muted ow-small">
          Months are closed in order. To change anything in it later, reopen it (with a reason). Teacher pay can still be recorded.
        </p>
        {error && <Notice tone="red">{error}</Notice>}
      </div>
    </Modal>
  );
}

function ReopenModal({ month, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reopen = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost(`/months/${month}/reopen`, { reason });
      onSaved(r.message || 'Open again.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  return (
    <Modal
      title={`Reopen ${monthLabel(month)}?`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-reopen-form" disabled={busy}>
            {busy ? 'Reopening…' : 'Reopen'}
          </Button>
        </>
      }
    >
      <form id="ow-reopen-form" className="ow-form" onSubmit={reopen} noValidate>
        <p className="ow-muted ow-small">Its numbers are counted live again until you close it again. Later months must be open first.</p>
        <Field label="Why? (kept in the owner log)">
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} disabled={busy} autoFocus />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---------- the month view ----------
export default function OverviewScreen({ month, thisMonth, notify, go, reloadSettings }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // 'owner_pay' | 'bonus' | 'close' | 'reopen'
  const [version, setVersion] = useState(0); // a save reloads the charts too

  const load = useCallback(async () => {
    try {
      setError('');
      setData(await ownerGet('/summary', { month }));
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const saved = (message) => {
    setDialog(null);
    notify(message);
    load();
    setVersion((v) => v + 1);
    reloadSettings();
  };

  if (error && !data) {
    return (
      <div className="ow-form">
        <Notice tone="red">{error}</Notice>
        <div>
          <Button onClick={load}>Try again</Button>
        </div>
      </div>
    );
  }
  if (!data) return <Loading />;

  const f = data.figures;
  const b = data.buffer;
  const p = data.payroll;
  const closed = data.closed;
  const finished = month < thisMonth;
  const payouts = data.payouts || [];
  const canRecord = !closed && b.tracked;

  let statusChip = <Chip tone="green">This month</Chip>;
  if (closed) statusChip = <Chip tone="gold">Closed {formatDate(f.closedAt)}</Chip>;
  else if (finished) statusChip = <Chip>Open</Chip>;

  return (
    <>
      <div className="ow-page-head">
        <div>
          <div className="ow-eyebrow">Month view</div>
          <div className="ow-closed-band" style={{ marginTop: 6 }}>
            <h1 className="ow-page-title">{monthLabel(month)}</h1>
            {statusChip}
          </div>
        </div>
        <div className="ow-page-actions">
          {finished && !closed && <Button onClick={() => setDialog('close')}>Close month</Button>}
          {closed && (
            <Button kind="ghost" onClick={() => setDialog('reopen')}>
              Reopen
            </Button>
          )}
        </div>
      </div>

      {(data.notes || []).length > 0 && (
        <div className="ow-notices">
          {data.notes.map((n) => (
            <Notice key={n} tone={/below zero|above what/.test(n) ? 'red' : 'gold'}>
              {n}
            </Notice>
          ))}
        </div>
      )}

      <div className="ow-grid ow-cols-3">
        <Card className="ow-stat">
          <div className="ow-stat-label">Net profit</div>
          <div className={`ow-stat-value${f.profitCents < 0 ? ' ow-red' : ''}`}>{formatUsd(f.profitCents)}</div>
          <div className="ow-stat-sub">
            Income <Money cents={f.netIncomeCents} /> − expenses <Money cents={f.expensesCents} /> − payroll{' '}
            <Money cents={f.payrollOwedCents} />
          </div>
        </Card>

        <Card className="ow-stat">
          <div className="ow-stat-label">Buffer at the end of the month</div>
          {b.tracked ? (
            <>
              <div className={`ow-stat-value${b.endCents < 0 ? ' ow-red' : ''}`}>{formatUsd(b.endCents)}</div>
              <div className="ow-stat-sub">
                Started the month at <Money cents={b.startCents} />
              </div>
            </>
          ) : (
            <>
              <div className="ow-stat-value ow-muted">—</div>
              <div className="ow-stat-sub">
                {b.message}{' '}
                <Button kind="link" onClick={() => go({ view: 'settings' })}>
                  Open Settings
                </Button>
              </div>
            </>
          )}
        </Card>

        <Card className="ow-stat is-gold">
          <div className="ow-stat-label">Owner&apos;s pay this month</div>
          <div className="ow-stat-value ow-gold">{formatUsd(f.ownerPaidCents)}</div>
          <div className="ow-stat-sub">
            Fixed pay <Money cents={data.fixedPayCents} />
            {f.bonusPaidCents > 0 && (
              <>
                {' · '}bonus <Money cents={f.bonusPaidCents} />
              </>
            )}
            {b.tracked && !closed && (
              <>
                <br />
                {data.fixedPayCents > 0 && f.ownerPaidCents >= data.fixedPayCents ? (
                  'Fixed pay recorded in full'
                ) : (
                  <>
                    Suggested now <Money cents={b.suggestedPayCents} tone="gold" />
                  </>
                )}{' '}
                · available <Money cents={b.availableCents} />
              </>
            )}
          </div>
          <div className="ow-page-actions" style={{ marginTop: 16 }}>
            <Button kind="primary" onClick={() => setDialog('owner_pay')} disabled={!canRecord}>
              Record owner&apos;s pay
            </Button>
            <Button onClick={() => setDialog('bonus')} disabled={!canRecord}>
              Record bonus
            </Button>
          </div>
          {closed && <div className="ow-stat-sub">Reopen the month to record pay.</div>}
        </Card>
      </div>

      <div className="ow-grid ow-cols-3">
        <Card
          title="Income"
          aside={
            <Button kind="link" onClick={() => go({ view: 'income' })}>
              Open →
            </Button>
          }
        >
          <div className="ow-rows">
            <Row label="PayPal received (gross)">
              <Money cents={f.paypalGrossCents} />
            </Row>
            <Row label="PayPal fees">
              <Money cents={-f.paypalFeeCents} tone="muted" />
            </Row>
            <Row label="PayPal net">
              <Money cents={f.paypalNetCents} />
            </Row>
            <Row label="Collection fees" hint="My part of money collected for others">
              <Money cents={f.collectionFeesCents} tone="auto" />
            </Row>
            <Row label="Other income">
              <Money cents={f.otherIncomeCents} />
            </Row>
            <Row label="Net income" total>
              <Money cents={f.netIncomeCents} tone="green" />
            </Row>
          </div>
          {data.heldForOthersCents > 0 && (
            <p className="ow-small ow-muted" style={{ marginTop: 12 }}>
              Held for others (all months): <Money cents={data.heldForOthersCents} />
            </p>
          )}
        </Card>

        <Card
          title="Expenses"
          aside={
            <Button kind="link" onClick={() => go({ view: 'expenses' })}>
              Open →
            </Button>
          }
        >
          <div className="ow-rows">
            {(f.expensesByCategory || []).length === 0 && <div className="ow-empty">No expenses this month.</div>}
            {(f.expensesByCategory || []).map((c) => (
              <Row key={c.category} label={c.category}>
                <Money cents={c.cents} />
              </Row>
            ))}
            <Row label="Expenses" total>
              <Money cents={f.expensesCents} />
            </Row>
          </div>
        </Card>

        <Card
          title="Teacher payroll"
          aside={
            <Button kind="link" onClick={() => go({ view: 'payroll' })}>
              Open →
            </Button>
          }
        >
          <div className="ow-rows">
            <Row label="Owed" hint={`${(p.teachers || []).length} teacher(s)`}>
              <Money cents={p.owedCents} />
            </Row>
            <Row label="Paid">
              <Money cents={p.paidCents} />
            </Row>
            <Row label="Still to pay" total>
              <Money cents={p.outstandingCents} tone={p.outstandingCents > 0 ? 'gold' : undefined} />
            </Row>
          </div>
          <p className="ow-small ow-muted" style={{ marginTop: 12 }}>
            Your own teaching: <span className="ow-num">{Number(f.myTeachingHours || 0)}</span> hour(s), covered by your
            owner&apos;s pay (not counted here).
          </p>
        </Card>
      </div>

      <div className="ow-grid ow-cols-2">
        <Card title="Buffer this month">
          {b.tracked ? (
            <div className="ow-rows">
              <Row label="Buffer at the start">
                <Money cents={b.startCents} />
              </Row>
              <Row label="+ Net profit">
                <Money cents={f.profitCents} tone="auto" />
              </Row>
              <Row label="− Owner's pay">
                <Money cents={-f.ownerPaidCents} tone="muted" />
              </Row>
              <Row label="− Bonus">
                <Money cents={-f.bonusPaidCents} tone="muted" />
              </Row>
              <Row label="Buffer at the end" total>
                <Money cents={b.endCents} tone={b.endCents < 0 ? 'red' : 'gold'} />
              </Row>
            </div>
          ) : (
            <div className="ow-empty">{b.message}</div>
          )}
        </Card>

        <Card
          title="Pay and bonus recorded"
          aside={
            <Button kind="link" onClick={() => go({ view: 'pay' })}>
              All →
            </Button>
          }
        >
          {payouts.length === 0 ? (
            <div className="ow-empty">Nothing recorded for {monthLabel(month)} yet.</div>
          ) : (
            <div className="ow-table-wrap">
              <table className="ow-table ow-stack">
                <thead>
                  <tr>
                    <th>What</th>
                    <th>Paid on</th>
                    <th className="num">Amount</th>
                    <th>Budget app</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((x) => (
                    <tr key={x.id} className={x.voided ? 'ow-muted' : ''}>
                      <td data-label="What">
                        {KIND_LABEL[x.kind] || x.kind}
                        {x.overAvailable && !x.voided && (
                          <>
                            {' '}
                            <Chip tone="red">Over available</Chip>
                          </>
                        )}
                        {x.note && <div className="ow-small ow-muted">{x.note}</div>}
                      </td>
                      <td className="ow-nowrap" data-label="Paid on">{formatDate(x.paidAt)}</td>
                      <td className="num" data-label="Amount" style={x.voided ? { textDecoration: 'line-through' } : undefined}>
                        {formatUsd(x.amountCents)}
                      </td>
                      <td data-label="Budget app">{deliveryChip(x)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="ow-small ow-muted" style={{ marginTop: 12 }}>
            {data.budgetLink && data.budgetLink.on
              ? 'Each one is sent to your budget app by itself. One that failed can be sent again on Pay & bonus.'
              : 'Not sent: the link to your budget app is not set up on Render yet. Anything recorded now is sent once it is.'}
          </p>
        </Card>
      </div>

      <OverviewCharts month={month} thisMonth={thisMonth} version={version} />

      {(dialog === 'owner_pay' || dialog === 'bonus') && (
        <RecordPayoutModal
          kind={dialog}
          month={month}
          suggestedCents={b.tracked ? b.suggestedPayCents : 0}
          onClose={() => setDialog(null)}
          onSaved={saved}
          go={go}
        />
      )}
      {dialog === 'close' && <CloseMonthModal month={month} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog === 'reopen' && <ReopenModal month={month} onClose={() => setDialog(null)} onSaved={saved} />}
    </>
  );
}
