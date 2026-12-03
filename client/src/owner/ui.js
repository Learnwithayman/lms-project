// 💼 Item 10 (3 Dec 2026): OWNER PAGE small building blocks (cards, rows, buttons, fields, dialogs).
// Styles are in owner.css (class names start with "ow-").
import React, { useEffect } from 'react';
import { formatUsd } from './money';

// An amount in USD. tone: 'auto' (red when below zero), 'green', 'gold', 'red', 'muted' or none.
export const Money = ({ cents, tone, className = '' }) => {
  const n = Number(cents) || 0;
  let toneClass = '';
  if (tone === 'auto') toneClass = n < 0 ? 'ow-red' : '';
  else if (tone) toneClass = `ow-${tone}`;
  return <span className={['ow-num', toneClass, className].filter(Boolean).join(' ')}>{formatUsd(n)}</span>;
};

export const Card = ({ title, aside, className = '', children }) => (
  <section className={['ow-card', className].filter(Boolean).join(' ')}>
    {(title || aside) && (
      <header className="ow-card-head">
        {title ? <h3 className="ow-card-title">{title}</h3> : <span />}
        {aside}
      </header>
    )}
    {children}
  </section>
);

// One line of a money list: label on the left, value on the right
export const Row = ({ label, hint, total = false, children }) => (
  <div className={total ? 'ow-row is-total' : 'ow-row'}>
    <span className="ow-row-label">
      {label}
      {hint && <small>{hint}</small>}
    </span>
    <span className="ow-row-value">{children}</span>
  </div>
);

export const Button = ({ kind = 'default', block = false, className = '', type = 'button', ...rest }) => (
  <button
    type={type}
    className={['ow-btn', kind !== 'default' && `ow-btn-${kind}`, block && 'ow-btn-block', className].filter(Boolean).join(' ')}
    {...rest}
  />
);

export const Field = ({ label, hint, error, children }) => (
  <label className="ow-field">
    <span className="ow-field-label">{label}</span>
    {children}
    {hint && !error && <span className="ow-field-hint">{hint}</span>}
    {error && <span className="ow-field-error">{error}</span>}
  </label>
);

export const Notice = ({ tone = 'gold', children }) => (
  <div className={`ow-notice ow-notice-${tone}`} role={tone === 'red' ? 'alert' : undefined}>
    {children}
  </div>
);

export const Chip = ({ tone, children }) => (
  <span className={tone ? `ow-chip ow-chip-${tone}` : 'ow-chip'}>{children}</span>
);

export const Loading = ({ text = 'Loading…' }) => <div className="ow-loading">{text}</div>;

// A box on the page that asks first. Closes with Esc or a click outside (not while saving).
export const Modal = ({ title, onClose, busy = false, footer, children }) => {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  return (
    <div
      className="ow-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="ow-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="ow-dialog-title">{title}</h2>
        {children}
        {footer && <div className="ow-dialog-foot">{footer}</div>}
      </div>
    </div>
  );
};
