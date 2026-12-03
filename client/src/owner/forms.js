// 💼 Item 10 (3 Dec 2026): OWNER PAGE pieces shared by the screens: loading a screen's data, the screen title,
// the "this month is closed" note, the amount boxes (USD, or EGP with a rate and a live USD preview), and the box
// that asks for a reason before a Void or an Undo.
import React, { useCallback, useEffect, useState } from 'react';
import { ownerGet } from './ownerApi';
import { formatEgp, formatUsd, usdPreview } from './money';
import { monthLabel } from './months';
import { Button, Field, Loading, Modal, Notice } from './ui';

// GET a screen's data: { data, error, reload }. A 401 already took the page back to the login.
export const useOwnerData = (path, params) => {
  const key = JSON.stringify(params || {});
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setError('');
      setData(await ownerGet(path, JSON.parse(key)));
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    }
  }, [path, key]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, reload };
};

// The screen title: a small line above it (the month), the title, a chip and the buttons on the right
export const ScreenHead = ({ eyebrow, title, chip, children }) => (
  <div className="ow-page-head">
    <div>
      {eyebrow && <div className="ow-eyebrow">{eyebrow}</div>}
      <div className="ow-closed-band" style={{ marginTop: eyebrow ? 6 : 0 }}>
        <h1 className="ow-page-title">{title}</h1>
        {chip}
      </div>
    </div>
    {children && <div className="ow-page-actions">{children}</div>}
  </div>
);

// Shown instead of a screen while it loads or when it could not load
export const ScreenState = ({ error, onRetry }) =>
  error ? (
    <div className="ow-form">
      <Notice tone="red">{error}</Notice>
      <div>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    </div>
  ) : (
    <Loading />
  );

export const ClosedNotice = ({ month, go, text }) => (
  <Notice>
    {text || `${monthLabel(month)} is closed, so it cannot be changed.`}{' '}
    <Button kind="link" onClick={() => go({ view: 'overview', month })}>
      Reopen it on the Overview
    </Button>
  </Notice>
);

// "EGP 1,200.00 at 50.2 = $23.90", or "$23.90"
export const AmountText = ({ item }) => {
  if (item.currency === 'EGP') {
    return (
      <>
        <span className="ow-num">{formatUsd(item.usdCents)}</span>
        <div className="ow-small ow-muted ow-num">
          {formatEgp(item.amountCents)}
          {item.rate ? ` at ${item.rate}` : ''}
        </div>
      </>
    );
  }
  return <span className="ow-num">{formatUsd(item.usdCents !== undefined ? item.usdCents : item.amountCents)}</span>;
};

// Amount + currency (+ the rate for EGP, with the USD it comes to). The server does the real counting.
export const MoneyFields = ({ amount, setAmount, currency, setCurrency, rate, setRate, disabled, label = 'Amount', autoFocus }) => {
  const preview = currency === 'EGP' ? usdPreview(amount, rate) : null;
  return (
    <>
      <div className="ow-form-row">
        <Field label={label}>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            disabled={disabled}
            autoFocus={autoFocus}
          />
        </Field>
        <Field label="Currency">
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={disabled}>
            <option value="USD">USD</option>
            <option value="EGP">EGP</option>
          </select>
        </Field>
      </div>
      {currency === 'EGP' && (
        <Field
          label="Rate (EGP for 1 USD)"
          hint={preview && preview.usdCents ? `= ${formatUsd(preview.usdCents)}` : preview ? preview.error : ''}
        >
          <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="50.2" disabled={disabled} />
        </Field>
      )}
    </>
  );
};

// Asks for a short reason (kept in the record and the owner log), then runs onConfirm(reason) → the server's message
export function ReasonModal({ title, intro, actionLabel = 'Void', busyLabel = 'Voiding…', onConfirm, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const message = await onConfirm(reason);
      onDone(message || 'Done.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="danger" type="submit" form="ow-reason-form" disabled={busy}>
            {busy ? busyLabel : actionLabel}
          </Button>
        </>
      }
    >
      <form id="ow-reason-form" className="ow-form" onSubmit={submit} noValidate>
        {intro && <div className="ow-small ow-muted">{intro}</div>}
        <Field label="Why? (kept in the owner log)">
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} disabled={busy} autoFocus />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}
