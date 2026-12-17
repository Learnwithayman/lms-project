// 💼 Item 10 (3 Dec 2026): OWNER PAGE frame: top bar (name, month picker, PayPal sync time, Log out), the menu,
// the screen for the chosen menu item, and the "you will be logged out" warning.
// The screen and month are kept in the address (/owner?view=income&month=2026-11), so Refresh and Back keep your place.
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getLastUsedAt, ownerGet, SEEN_SLACK_MS } from './ownerApi';
import { addMonths, cairoMonth, clockText, formatDateTime, formatTime, friendlyText, isMonthKey, monthLabel } from './months';
import { Button } from './ui';
import OverviewScreen from './OverviewScreen';
import IncomeScreen from './IncomeScreen';
import ExpensesScreen from './ExpensesScreen';
import PayrollScreen from './PayrollScreen';
import PayScreen from './PayScreen';
import SettingsScreen from './SettingsScreen';
import LogScreen from './LogScreen';

export const VIEWS = [
  { key: 'overview', label: 'Overview' },
  { key: 'income', label: 'Income' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'payroll', label: 'Payroll' },
  { key: 'pay', label: 'Pay & bonus' },
  { key: 'settings', label: 'Settings' },
  { key: 'log', label: 'Owner log' }
];

const SCREENS = {
  overview: OverviewScreen,
  income: IncomeScreen,
  expenses: ExpensesScreen,
  payroll: PayrollScreen,
  pay: PayScreen,
  settings: SettingsScreen,
  log: LogScreen
};
// These screens show one month: they start again when the month changes. The others show all months.
const MONTHLY = ['overview', 'income', 'expenses', 'payroll'];

const WARN_MS = 2 * 60 * 1000; // the warning shows 2 minutes before the end

// "You will be logged out in 2:00". Counts from this tab's last call to the server (the server's own clock is the
// one that decides; this only warns in time). The page never calls the server by itself, so only "Stay logged in"
// or using the page keeps the login open.
function IdleGuard({ session, onEnd }) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const idleMs = (Number(session.idleMinutes) || 15) * 60 * 1000;
  const idleEnd = (getLastUsedAt() || now) + idleMs - SEEN_SLACK_MS;
  const maxEnd = session.expiresAt ? new Date(session.expiresAt).getTime() : Infinity;

  useEffect(() => {
    if (now >= maxEnd) onEnd('Your owner login reached 8 hours. Please log in again.');
    else if (now >= idleEnd) onEnd('You were logged out after 15 minutes of no use. Please log in again.');
  }, [now, idleEnd, maxEnd, onEnd]);

  const stay = async () => {
    setBusy(true);
    try {
      await ownerGet('/session');
    } catch (e) {
      // a 401 already took the page back to the login
    }
    setBusy(false);
    setNow(Date.now());
  };

  if (maxEnd - now <= WARN_MS && maxEnd <= idleEnd) {
    return (
      <div className="ow-idle" role="alert">
        <span>
          Your 8-hour owner login ends in <strong className="ow-num">{clockText(maxEnd - now)}</strong>. Please log in again after it.
        </span>
      </div>
    );
  }
  if (idleEnd - now <= WARN_MS) {
    return (
      <div className="ow-idle" role="alert">
        <span>
          No use for a while: you will be logged out in <strong className="ow-num">{clockText(idleEnd - now)}</strong>.
        </span>
        <Button kind="primary" onClick={stay} disabled={busy}>
          Stay logged in
        </Button>
      </div>
    );
  }
  return null;
}

export default function OwnerShell({ session, onLogout, onEnd }) {
  const [params, setParams] = useSearchParams();
  const thisMonth = cairoMonth();
  const askedView = params.get('view');
  const view = VIEWS.some((v) => v.key === askedView) ? askedView : 'overview';
  const askedMonth = params.get('month');
  const month = isMonthKey(askedMonth) && askedMonth <= thisMonth ? askedMonth : thisMonth;

  const [settings, setSettings] = useState(null);
  const [toast, setToast] = useState(null); // { text, tone }

  const loadSettings = useCallback(async () => {
    try {
      setSettings(await ownerGet('/settings'));
    } catch (e) {
      // each screen shows its own errors
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const go = useCallback(
    (next) => {
      const nextView = next.view || view;
      setParams({ view: nextView, month: next.month || month });
      if (nextView !== view) window.scrollTo(0, 0);
    },
    [setParams, view, month]
  );

  // a short message at the bottom (tone 'red' for something that did not work)
  const notify = useCallback((text, tone) => setToast({ text: friendlyText(text), tone }), []);
  const screenProps = { month, thisMonth, settings, reloadSettings: loadSettings, notify, go };
  const Screen = SCREENS[view] || OverviewScreen;

  return (
    <>
      <header className="ow-topbar">
        <div className="ow-topbar-inner">
          <div className="ow-topbar-row">
            <div className="ow-brand">
              <span className="ow-brand-name">Learn With Ayman</span>
              <span className="ow-brand-tag">Owner</span>
            </div>
            <div className="ow-monthpick">
              <button type="button" aria-label="Previous month" onClick={() => go({ month: addMonths(month, -1) })}>
                ‹
              </button>
              <span className="ow-monthpick-label">{monthLabel(month)}</span>
              <button
                type="button"
                aria-label="Next month"
                disabled={month >= thisMonth}
                onClick={() => go({ month: addMonths(month, 1) })}
              >
                ›
              </button>
            </div>
            <div className="ow-topbar-side">
              <span className="ow-sync">
                {settings && settings.incomeSyncedAt
                  ? `PayPal synced ${formatDateTime(settings.incomeSyncedAt)}`
                  : 'PayPal not synced yet'}
              </span>
              {settings && settings.budgetAppUrl && (
                // 17 Dec: opens the personal budget app in a new tab (this owner login stays in this tab)
                <a
                  className="ow-btn ow-btn-ghost"
                  href={settings.budgetAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens My Money in a new tab. It asks for its own login."
                >
                  My Money ↗
                </a>
              )}
              <Button
                kind="ghost"
                onClick={onLogout}
                title={session.expiresAt ? `This login ends at ${formatTime(session.expiresAt)} at the latest.` : undefined}
              >
                Log out
              </Button>
            </div>
          </div>
          <nav className="ow-nav" aria-label="Owner menu">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                className={v.key === view ? 'is-active' : ''}
                aria-current={v.key === view ? 'page' : undefined}
                onClick={() => go({ view: v.key })}
              >
                {v.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="ow-main">
        <Screen key={MONTHLY.includes(view) ? `${view}-${month}` : view} {...screenProps} />
      </main>

      {toast && (
        <div className={toast.tone === 'red' ? 'ow-toast is-red' : 'ow-toast'} role="status">
          {toast.text}
        </div>
      )}
      <IdleGuard session={session} onEnd={onEnd} />
    </>
  );
}
