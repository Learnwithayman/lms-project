// 💼 Item 10 (3 Dec 2026): OWNER PAGE Payroll screen (plan 3d, screen 6).
// Each teacher: owed (the monthly slip, or an estimate from completed classes until the slip is made on the 1st),
// paid and still to pay, with Pay all or Pay part (amount, date, method, note). The payments list has Void.
// Ayman's own teacher account is left out (his teaching is covered by his owner's pay; its hours are information only).
// Paying a teacher is allowed in a closed month too (that month's profit counts what is owed, not what is paid).
import React, { useState } from 'react';
import { ownerPost } from './ownerApi';
import { centsToInput, formatUsd } from './money';
import { cairoDay, formatDate, monthLabel } from './months';
import { Button, Card, Chip, Field, Modal, Money, Notice } from './ui';
import { ReasonModal, ScreenHead, ScreenState, useOwnerData } from './forms';

function PayTeacherModal({ teacher, month, all, onClose, onSaved }) {
  const [amount, setAmount] = useState(all && teacher.outstandingCents > 0 ? centsToInput(teacher.outstandingCents) : '');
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
      const r = await ownerPost('/payroll/payments', { teacherId: teacher.teacherId, month, amount, date, method, note });
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title={`Pay ${teacher.name}`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-teacherpay-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-teacherpay-form" className="ow-form" onSubmit={save} noValidate>
        <p className="ow-small ow-muted">
          For {monthLabel(month)} · owed <Money cents={teacher.owedCents} /> · paid <Money cents={teacher.paidCents} /> · still to pay{' '}
          <Money cents={teacher.outstandingCents} tone={teacher.outstandingCents > 0 ? 'gold' : undefined} />
        </p>
        <div className="ow-form-row">
          <Field label="Amount (USD)">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" disabled={busy} autoFocus />
          </Field>
          <Field label="Paid on">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} />
          </Field>
        </div>
        <Field label="How (optional)">
          <input value={method} onChange={(e) => setMethod(e.target.value)} maxLength={60} placeholder="For example: Vodafone Cash" disabled={busy} />
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={busy} />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

export default function PayrollScreen({ month, thisMonth, notify }) {
  const payroll = useOwnerData('/payroll', { month });
  const [dialog, setDialog] = useState(null);

  const saved = (message) => {
    setDialog(null);
    notify(message);
    payroll.reload();
  };

  if (!payroll.data) return <ScreenState error={payroll.error} onRetry={payroll.reload} />;

  const d = payroll.data;
  const teachers = d.teachers || [];
  const payments = d.payments || [];
  const anyEstimate = teachers.some((t) => t.source === 'estimate');

  return (
    <>
      <ScreenHead eyebrow={monthLabel(month)} title="Teacher payroll" chip={d.closed ? <Chip tone="gold">Closed</Chip> : null} />

      {d.closed && <Notice>{monthLabel(month)} is closed, but teacher pay can still be recorded.</Notice>}

      <div className="ow-grid ow-stats-3">
        <Card className="ow-stat">
          <div className="ow-stat-label">Owed</div>
          <div className="ow-stat-value">{formatUsd(d.owedCents)}</div>
          <div className="ow-stat-sub">{teachers.length} teacher(s)</div>
        </Card>
        <Card className="ow-stat">
          <div className="ow-stat-label">Paid</div>
          <div className="ow-stat-value">{formatUsd(d.paidCents)}</div>
        </Card>
        <Card className="ow-stat">
          <div className="ow-stat-label">Still to pay</div>
          <div className={`ow-stat-value${d.outstandingCents > 0 ? ' ow-gold' : ''}`}>{formatUsd(d.outstandingCents)}</div>
        </Card>
      </div>

      <Card title="Teachers">
        {teachers.length === 0 ? (
          <div className="ow-empty">No teacher pay for {monthLabel(month)}.</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th className="num">Hours</th>
                  <th className="num">Owed</th>
                  <th className="num">Paid</th>
                  <th className="num">Still to pay</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.teacherId}>
                    <td data-label="Teacher">
                      {t.name}
                      {t.source === 'estimate' && (
                        <>
                          {' '}
                          <Chip>Estimate</Chip>
                        </>
                      )}
                    </td>
                    <td className="num" data-label="Hours">
                      {Number(t.hours || 0)}
                    </td>
                    <td className="num" data-label="Owed">
                      {formatUsd(t.owedCents)}
                    </td>
                    <td className="num" data-label="Paid">
                      {formatUsd(t.paidCents)}
                    </td>
                    <td className={`num${t.outstandingCents > 0 ? ' ow-gold' : t.outstandingCents < 0 ? ' ow-red' : ''}`} data-label="Still to pay">
                      {formatUsd(t.outstandingCents)}
                    </td>
                    <td className="ow-cell-actions">
                      {t.outstandingCents > 0 && (
                        <Button kind="primary" onClick={() => setDialog({ type: 'pay', teacher: t, all: true })}>
                          Pay all
                        </Button>
                      )}
                      <Button onClick={() => setDialog({ type: 'pay', teacher: t, all: false })}>Pay part</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {anyEstimate && (
          <p className="ow-small ow-muted" style={{ marginTop: 12 }}>
            &quot;Estimate&quot; = counted from the completed classes{month === thisMonth ? ' so far' : ''}, until the monthly slip is made on the 1st.
          </p>
        )}
        <p className="ow-small ow-muted" style={{ marginTop: 6 }}>
          {d.myTeaching
            ? `Your own teaching: ${Number(d.myTeaching.hours || 0)} hour(s). It is covered by your owner's pay, so it is not paid here.`
            : "Your own teacher account is not in this list: your teaching is covered by your owner's pay."}
        </p>
      </Card>

      <Card title={`Payments for ${monthLabel(month)}`}>
        {payments.length === 0 ? (
          <div className="ow-empty">No teacher payments recorded for {monthLabel(month)} yet.</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Paid on</th>
                  <th>Teacher</th>
                  <th className="num">Amount</th>
                  <th>How</th>
                  <th>Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className={p.voided ? 'ow-voided' : ''}>
                    <td className="ow-nowrap" data-label="Paid on">{formatDate(p.date)}</td>
                    <td data-label="Teacher">{p.teacherName || 'Teacher'}</td>
                    <td className="num" data-label="Amount">
                      {formatUsd(p.amountCents)}
                    </td>
                    <td data-label="How">{p.method || <span className="ow-muted">—</span>}</td>
                    <td data-label="Note">
                      {p.note || <span className="ow-muted">—</span>}
                      {p.voided && <div className="ow-small ow-muted">Voided: {p.voidReason}</div>}
                    </td>
                    <td className="ow-cell-actions">
                      {!p.voided && (
                        <Button kind="danger" onClick={() => setDialog({ type: 'void', payment: p })}>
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

      {dialog && dialog.type === 'pay' && (
        <PayTeacherModal teacher={dialog.teacher} month={month} all={dialog.all} onClose={() => setDialog(null)} onSaved={saved} />
      )}
      {dialog && dialog.type === 'void' && (
        <ReasonModal
          title="Void this payment?"
          intro={`${dialog.payment.teacherName || 'Teacher'} · ${formatUsd(dialog.payment.amountCents)} on ${formatDate(dialog.payment.date)}. It stays in the list, crossed out.`}
          onConfirm={async (reason) => (await ownerPost(`/payroll/payments/${dialog.payment.id}/void`, { reason })).message}
          onClose={() => setDialog(null)}
          onDone={saved}
        />
      )}
    </>
  );
}
