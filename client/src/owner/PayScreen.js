// 💼 Item 10 (3 Dec 2026): OWNER PAGE Pay & bonus screen (plan 3d, screen 7).
// Every owner's pay and bonus (all months, newest first): month, amount, date, the "over available" flag and whether
// it reached the personal budget app (Phase 4, 6 Dec: sent by itself, tried again if it does not arrive, and a failed
// one has "Send again"; without the link on Render they say "Not sent").
// Void needs a reason, and only works while the month is open and it was not delivered.
// Recording is done on the Overview (Record owner's pay / Record bonus).
import React, { useState } from 'react';
import { ownerPost } from './ownerApi';
import { formatUsd } from './money';
import { formatDate, formatDateTime, monthLabel } from './months';
import { Button, Card, Chip, Notice } from './ui';
import { ReasonModal, ScreenHead, ScreenState, useOwnerData } from './forms';

const KIND_LABEL = { owner_pay: "Owner's pay", bonus: 'Bonus' };

const deliveryChip = (p) => {
  if (p.voided) return <Chip>Voided</Chip>;
  const s = p.delivery ? p.delivery.status : 'not_sent';
  if (s === 'delivered') return <Chip tone="green">Delivered {formatDate(p.delivery.deliveredAt)}</Chip>;
  if (s === 'failed') return <Chip tone="red">Failed</Chip>;
  if (s === 'waiting') return <Chip tone="gold">Sending</Chip>;
  return <Chip>Not sent</Chip>;
};

// Phase 4: under the chip, why it has not arrived yet and when the next try is
const deliveryNote = (p, tries) => {
  const d = p.delivery || {};
  if (p.voided || !d.lastError) return null;
  if (d.status === 'failed') return <div className="ow-small ow-muted">Tried {d.attempts} times: {d.lastError}</div>;
  if (d.status === 'waiting' && d.attempts > 0) {
    return (
      <div className="ow-small ow-muted">
        Try {d.attempts} of {tries} did not arrive: {d.lastError}
        {d.nextAttemptAt ? ` Next try: ${formatDateTime(d.nextAttemptAt)}.` : ''}
      </div>
    );
  }
  return null;
};

export default function PayScreen({ notify, reloadSettings }) {
  const payouts = useOwnerData('/payouts');
  const [dialog, setDialog] = useState(null);
  const [busyId, setBusyId] = useState('');

  const saved = (message) => {
    setDialog(null);
    notify(message);
    payouts.reload();
    reloadSettings();
  };

  // Phase 4: "Send again" for one that failed to arrive
  const sendAgain = async (p) => {
    setBusyId(p.id);
    try {
      notify((await ownerPost(`/payouts/${p.id}/resend`, {})).message);
      payouts.reload();
    } catch (e) {
      notify(e.message, 'red');
    }
    setBusyId('');
  };

  if (!payouts.data) return <ScreenState error={payouts.error} onRetry={payouts.reload} />;

  const items = payouts.data.items || [];
  const link = payouts.data.link || { on: false, tries: 6 };

  return (
    <>
      <ScreenHead eyebrow="All months" title="Pay & bonus" />

      {link.on ? (
        <p className="ow-small ow-muted" style={{ marginTop: 0 }}>
          Each one is sent to your budget app by itself. If it does not arrive, it is tried again after 1 minute, 5 minutes,
          30 minutes, 2 hours and 6 hours. After that it says Failed, with Send again.
        </p>
      ) : (
        <Notice>Not sent: the link to your budget app is not set up on Render yet. Anything recorded now is sent once it is.</Notice>
      )}

      <Card title="Owner's pay and bonuses">
        {items.length === 0 ? (
          <div className="ow-empty">Nothing recorded yet. Record owner&apos;s pay or a bonus on the Overview.</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>What</th>
                  <th>Paid on</th>
                  <th className="num">Amount</th>
                  <th>Budget app</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id} className={p.voided ? 'ow-voided' : ''}>
                    <td className="ow-nowrap" data-label="Month">{monthLabel(p.month)}</td>
                    <td data-label="What">
                      {KIND_LABEL[p.kind] || p.kind}
                      {p.overAvailable && !p.voided && (
                        <>
                          {' '}
                          <Chip tone="red">Over available</Chip>
                        </>
                      )}
                      {p.note && <div className="ow-small ow-muted">{p.note}</div>}
                      {p.voided && <div className="ow-small ow-muted">Voided: {p.voidReason}</div>}
                    </td>
                    <td className="ow-nowrap" data-label="Paid on">{formatDate(p.paidAt)}</td>
                    <td className="num" data-label="Amount">
                      {formatUsd(p.amountCents)}
                    </td>
                    <td data-label="Budget app">
                      {deliveryChip(p)}
                      {deliveryNote(p, link.tries)}
                    </td>
                    <td className="ow-cell-actions">
                      {!p.voided && link.on && p.delivery && p.delivery.status === 'failed' && (
                        <Button kind="primary" onClick={() => sendAgain(p)} disabled={busyId === p.id}>
                          {busyId === p.id ? 'Sending…' : 'Send again'}
                        </Button>
                      )}
                      {!p.voided && (!p.delivery || p.delivery.status !== 'delivered') && (
                        <Button kind="danger" onClick={() => setDialog({ type: 'void', payout: p })}>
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

      {dialog && dialog.type === 'void' && (
        <ReasonModal
          title={`Void this ${dialog.payout.kind === 'bonus' ? 'bonus' : "owner's pay"}?`}
          intro={`${formatUsd(dialog.payout.amountCents)} for ${monthLabel(dialog.payout.month)}, paid on ${formatDate(dialog.payout.paidAt)}. The buffer goes back up by this amount. The month must be open.`}
          onConfirm={async (reason) => (await ownerPost(`/payouts/${dialog.payout.id}/void`, { reason })).message}
          onClose={() => setDialog(null)}
          onDone={saved}
        />
      )}
    </>
  );
}
