// 💼 Item 10 (3 Dec 2026): OWNER PAGE Owner log (plan 3d, screen 9).
// Logins, failed tries and every change, newest first (GET /api/owner/audit), 50 at a time with "Show more".
// Each entry is written in plain words from what the server saved; anything unknown is shown as it is.
import React, { useCallback, useEffect, useState } from 'react';
import { ownerGet } from './ownerApi';
import { formatUsd } from './money';
import { formatDateTime, friendlyText, isMonthKey, monthLabel } from './months';
import { Button, Card, Chip, Loading, Notice } from './ui';
import { ScreenHead } from './forms';

const PAGE = 50;

const usd = (cents) => (typeof cents === 'number' ? formatUsd(cents) : '');
const month = (key) => (isMonthKey(key) ? monthLabel(key) : key || '');
const because = (reason) => (reason ? ` Reason: ${reason}` : '');

// Why a login failed (the server saves a short code)
const FAIL_REASONS = {
  password: 'Wrong email or password.',
  code: 'Wrong WhatsApp code.',
  'backup-code': 'Wrong backup code.',
  'old-code': 'A code that had expired or was already used.',
  'set-password': 'Tried to set a password when that was not open.' // 4 Dec
};
const failText = (reason) => FAIL_REASONS[reason] || friendlyText(reason || '');

const SETTING_NAMES = {
  ownerPayCents: "owner's pay",
  bufferStartCents: 'starting buffer',
  startMonth: 'start month',
  myTeacherId: 'my teacher account',
  categories: 'expense categories'
};

const settingValue = (key, value, teacherName) => {
  if (key === 'ownerPayCents' || key === 'bufferStartCents') return usd(value);
  if (key === 'startMonth') return value ? month(value) : 'none';
  if (key === 'myTeacherId') return value ? teacherName(value) : 'none';
  if (key === 'categories') return (value || []).join(', ');
  return String(value);
};

// 5 Dec (Ayman chose A, "Remember each payer"): the "every time" tick for a payer
const everyTimeText = (action, d) => {
  if (action === 'paypal-auto-sorted') return ' Your "every time" choice for this payer.';
  const parts = [];
  if (d.auto) parts.push(' Every time for this payer from now on.');
  if (d.autoOff) parts.push(' No longer every time for this payer.');
  if (d.alsoSorted) parts.push(` ${d.alsoSorted} more from this payer sorted the same way.`);
  return parts.join('');
};

// What happened, in words: { title, text, tone }
const describe = (a, teacherName) => {
  const d = a.detail || {};
  switch (a.action) {
    case 'login':
      return { title: 'Logged in', text: d.via === 'backup' ? 'With a backup code.' : 'With the WhatsApp code.', tone: 'green' };
    case 'login-code-sent':
      return { title: 'Login code sent', text: d.sent === false ? 'The WhatsApp message could not be sent.' : 'To the WhatsApp code group.' };
    case 'login-failed':
      return { title: 'Failed login', text: failText(d.reason), tone: 'red' };
    case 'login-locked':
      return { title: 'Login locked', text: `Too many failed tries. Last one: ${failText(d.reason).toLowerCase()}`, tone: 'red' };
    case 'logout':
      return { title: 'Logged out', text: '' };
    // 4 Dec: the easier start (scripts/ownerSetup.js, then "Set your password")
    case 'owner-created':
      return { title: 'Owner account made', text: d.from === 'setup-script' ? 'With a password nobody knew until you set yours.' : '', tone: 'gold' };
    case 'set-password-opened':
      return { title: '"Set your password" opened', text: `For ${d.hours || 48} hours.`, tone: 'gold' };
    case 'set-password-code-sent':
      return { title: 'Password code sent', text: d.sent === false ? 'The WhatsApp message could not be sent.' : 'To the WhatsApp code group.' };
    case 'password-set':
      return { title: 'Password set', text: 'After the WhatsApp code. Older owner logins were ended.', tone: 'gold' };
    case 'code-group-test-sent':
      return { title: 'Code group: test code sent', text: 'To a new group (not saved yet).' };
    case 'code-group-changed':
      return { title: 'Code group changed', text: 'Login codes now go to the new group.', tone: 'gold' };
    case 'settings-changed': {
      const before = d.before || {};
      const after = d.after || {};
      const parts = Object.keys(after).map(
        (k) => `${SETTING_NAMES[k] || k}: ${settingValue(k, before[k], teacherName)} → ${settingValue(k, after[k], teacherName)}`
      );
      return { title: 'Settings changed', text: parts.join(' · '), tone: 'gold' };
    }
    case 'month-closed':
      return { title: `${month(d.month)} closed`, text: `Profit ${usd(d.profitCents)}${typeof d.bufferEndCents === 'number' ? ` · buffer at the end ${usd(d.bufferEndCents)}` : ''}.` };
    case 'month-reopened':
      return { title: `${month(d.month)} reopened`, text: because(d.reason).trim(), tone: 'gold' };
    case 'income-synced':
      return { title: 'PayPal synced', text: `${(d.months || []).map(month).join(', ')}: ${d.added || 0} new.` };
    case 'paypal-sorted':
    case 'paypal-auto-sorted': // 5 Dec: sorted by itself ("every time" for this payer)
      return {
        title: a.action === 'paypal-auto-sorted' ? 'PayPal payment sorted by itself' : 'PayPal payment sorted',
        text: (d.sort === 'others' ? `For someone else · ${(d.feeBp || 0) / 100}% · PayPal fee paid by ${d.paypalFeeBy === 'them' ? 'them' : 'me'}.` : 'Mine.') + everyTimeText(a.action, d)
      };
    case 'other-income-added':
      return { title: 'Other income added', text: `${usd(d.usdCents)} in ${month(d.month)}${d.sort === 'others' ? ' (for someone else)' : ''}.` };
    case 'other-income-voided':
      return { title: 'Other income voided', text: `${usd(d.usdCents)} in ${month(d.month)}.${because(d.reason)}`, tone: 'red' };
    case 'held-paid-out':
      return { title: 'Paid to them', text: `${usd(d.amountCents)} of money held for someone else.` };
    case 'held-paid-out-undone':
      return { title: 'Paid to them: undone', text: `${usd(d.removed && d.removed.amountCents)}.${because(d.reason)}`, tone: 'red' };
    case 'expense-added':
      return { title: 'Expense added', text: `${d.category || ''} · ${usd(d.usdCents)} in ${month(d.month)}.` };
    case 'expense-voided':
      return { title: 'Expense voided', text: `${usd(d.usdCents)} in ${month(d.month)}.${because(d.reason)}`, tone: 'red' };
    case 'recurring-added':
      return { title: 'Recurring expense added', text: `${d.category || ''} · ${d.currency === 'EGP' ? `EGP ${((d.amountCents || 0) / 100).toFixed(2)}` : usd(d.amountCents)} a month.` };
    case 'recurring-changed': {
      const b = d.before || {};
      const n = d.after || {};
      const parts = [];
      if (b.amountCents !== n.amountCents || b.currency !== n.currency) parts.push(`amount ${b.currency} ${((b.amountCents || 0) / 100).toFixed(2)} → ${n.currency} ${((n.amountCents || 0) / 100).toFixed(2)}`);
      if (b.dayOfMonth !== n.dayOfMonth) parts.push(`day ${b.dayOfMonth} → ${n.dayOfMonth}`);
      if (b.toMonth !== n.toMonth) parts.push(`last month ${b.toMonth ? month(b.toMonth) : 'none'} → ${n.toMonth ? month(n.toMonth) : 'none'}`);
      if (b.active !== n.active) parts.push(n.active ? 'turned on' : 'turned off');
      return { title: `Recurring expense changed: ${n.category || b.category || ''}`, text: parts.join(' · ') };
    }
    case 'payroll-paid':
      return { title: 'Teacher paid', text: `${teacherName(d.teacher)} · ${usd(d.amountCents)} for ${month(d.month)}.` };
    case 'payroll-payment-voided':
      return { title: 'Teacher payment voided', text: `${teacherName(d.teacher)} · ${usd(d.amountCents)} for ${month(d.month)}.${because(d.reason)}`, tone: 'red' };
    case 'owner-pay-recorded':
    case 'bonus-recorded':
      return {
        title: a.action === 'bonus-recorded' ? 'Bonus recorded' : "Owner's pay recorded",
        text: `${usd(d.amountCents)} for ${month(d.month)}${d.overAvailable ? ' (above what was available)' : ''}.`,
        tone: d.overAvailable ? 'red' : 'gold'
      };
    case 'payout-voided':
      return { title: `${d.kind === 'bonus' ? 'Bonus' : "Owner's pay"} voided`, text: `${usd(d.amountCents)} for ${month(d.month)}.${because(d.reason)}`, tone: 'red' };
    case 'payout-send-again': // Phase 4
      return { title: `${d.kind === 'bonus' ? 'Bonus' : "Owner's pay"} sent again to the budget app`, text: `${usd(d.amountCents)} for ${month(d.month)}.` };
    case 'budget-code-sent': // Phase 4: the budget app's WhatsApp code (the code itself is never kept)
      return { title: 'Budget app code sent', text: d.purpose === 'set_password' ? 'To set the budget app password.' : 'To log in to the budget app.' };
    default:
      return { title: a.action, text: '' };
  }
};

export default function LogScreen({ settings }) {
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const teacherName = (id) => {
    const t = ((settings && settings.teachers) || []).find((x) => x.id === String(id));
    return t ? t.name : 'a teacher';
  };

  const load = useCallback(async (before) => {
    setLoading(true);
    setError('');
    try {
      const r = await ownerGet('/audit', before ? { limit: PAGE, before } : { limit: PAGE });
      const page = r.items || [];
      setItems((list) => (before ? [...list, ...page] : page));
      setMore(page.length === PAGE);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <ScreenHead eyebrow="All months" title="Owner log" />
      <Card title="Logins, failed tries and every change · newest first">
        {items.length === 0 && loading && <Loading />}
        {items.length === 0 && !loading && !error && <div className="ow-empty">Nothing in the log yet.</div>}
        {items.length > 0 && (
          <div className="ow-log">
            {items.map((a) => {
              const w = describe(a, teacherName);
              return (
                <div key={a.id} className="ow-log-row">
                  <div className="ow-log-time ow-num">{formatDateTime(a.at)}</div>
                  <div className="ow-log-what">
                    <div>
                      {w.tone ? <Chip tone={w.tone}>{w.title}</Chip> : <strong>{w.title}</strong>}
                    </div>
                    {w.text && <div className="ow-small ow-muted">{w.text}</div>}
                  </div>
                  <div className="ow-log-ip ow-small ow-muted ow-num">{a.ip || ''}</div>
                </div>
              );
            })}
          </div>
        )}
        {error && (
          <div style={{ marginTop: 12 }}>
            <Notice tone="red">{error}</Notice>
          </div>
        )}
        {(more || error) && (
          <div style={{ marginTop: 14 }}>
            <Button onClick={() => load(items.length ? items[items.length - 1].at : undefined)} disabled={loading}>
              {loading ? 'Loading…' : error ? 'Try again' : 'Show more'}
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
