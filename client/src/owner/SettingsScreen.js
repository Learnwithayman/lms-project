// 💼 Item 10 (3 Dec 2026): OWNER PAGE Settings screen (plan 3d, screen 8).
// - Owner's pay, the starting buffer, the start month, and my teacher account (chosen from the teacher list).
// - Expense categories: add, rename, remove (1 to 30).
// - Code group (Q2b): the current group, shown masked. To change it: type the new link, a test code goes to the NEW
//   group, type it in, and only then is it saved.
// - Backup codes left (new ones: createOwner.js, then type YES).
import React, { useState } from 'react';
import { ownerPost, ownerPut } from './ownerApi';
import { centsToInput } from './money';
import { formatTime } from './months';
import { Button, Card, Field, Loading, Notice } from './ui';
import { ScreenHead, useOwnerData } from './forms';

// ---------- owner's pay, buffer, start month, my teacher account ----------
function MoneySettings({ settings, onSaved }) {
  const start = {
    ownerPay: centsToInput(settings.ownerPayCents || 0),
    bufferStart: centsToInput(settings.bufferStartCents || 0),
    startMonth: settings.startMonth || '',
    myTeacherId: settings.myTeacherId || ''
  };
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    if (e) e.preventDefault();
    const changed = Object.keys(form).filter((k) => form[k] !== start[k]);
    if (!changed.length) {
      onSaved('Nothing changed.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await ownerPut('/settings', Object.fromEntries(changed.map((k) => [k, form[k]])));
      onSaved('Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Card title="Owner's pay and buffer">
      <form className="ow-form ow-form-half" onSubmit={save} noValidate>
        <div className="ow-form-row">
          <Field label="Owner's pay each month (USD)" hint="Suggested on the Overview when the buffer allows it.">
            <input inputMode="decimal" value={form.ownerPay} onChange={set('ownerPay')} disabled={busy} />
          </Field>
          <Field label="Starting buffer (USD)" hint="What the business had at the start of the start month.">
            <input inputMode="decimal" value={form.bufferStart} onChange={set('bufferStart')} disabled={busy} />
          </Field>
        </div>
        <div className="ow-form-row">
          <Field label="Start month" hint="The buffer is counted from this month.">
            <input type="month" value={form.startMonth} onChange={set('startMonth')} placeholder="2026-12" disabled={busy} />
          </Field>
          <Field
            label="My teacher account"
            hint={
              settings.myTeacherFound && form.myTeacherId === start.myTeacherId
                ? 'Found by the name "Ayman". Its hours are left out of payroll.'
                : 'Its hours are left out of payroll (covered by your owner\'s pay).'
            }
          >
            <select value={form.myTeacherId} onChange={set('myTeacherId')} disabled={busy}>
              <option value="">None</option>
              {(settings.teachers || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || 'Teacher'}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {error && <Notice tone="red">{error}</Notice>}
        <div>
          <Button kind="primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

// ---------- expense categories ----------
let nextKey = 1;
const withKeys = (names) => (names || []).map((name) => ({ key: nextKey++, name }));

function Categories({ settings, onSaved }) {
  const [list, setList] = useState(() => withKeys(settings.categories));
  const [added, setAdded] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const names = list.map((c) => c.name.trim()).filter(Boolean);
  const changed = JSON.stringify(names) !== JSON.stringify(settings.categories || []);

  const add = () => {
    const name = added.trim();
    if (!name) return;
    if (names.some((n) => n.toLowerCase() === name.toLowerCase())) {
      setError(`"${name}" is already in the list.`);
      return;
    }
    setError('');
    setList((l) => [...l, ...withKeys([name])]);
    setAdded('');
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await ownerPut('/settings', { categories: names });
      onSaved('Saved.');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Card title="Expense categories">
      <div className="ow-form">
        <div className="ow-cat-list">
          {list.map((c) => (
            <div key={c.key} className="ow-cat">
              <input
                value={c.name}
                maxLength={40}
                aria-label="Category name"
                onChange={(e) => setList((l) => l.map((x) => (x.key === c.key ? { ...x, name: e.target.value } : x)))}
                disabled={busy}
              />
              <Button kind="ghost" aria-label={`Remove ${c.name}`} onClick={() => setList((l) => l.filter((x) => x.key !== c.key))} disabled={busy || list.length <= 1}>
                Remove
              </Button>
            </div>
          ))}
        </div>
        <div className="ow-cat">
          <input
            value={added}
            maxLength={40}
            placeholder="New category"
            onChange={(e) => setAdded(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            disabled={busy || list.length >= 30}
          />
          <Button onClick={add} disabled={busy || !added.trim() || list.length >= 30}>
            Add
          </Button>
        </div>
        <p className="ow-small ow-muted">1 to 30 categories. &quot;Other&quot; can always be chosen. Old expenses keep the name they were saved with.</p>
        {error && <Notice tone="red">{error}</Notice>}
        <div>
          <Button kind="primary" onClick={save} disabled={busy || !changed}>
            {busy ? 'Saving…' : 'Save categories'}
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ---------- code group ----------
const GROUP_FROM = {
  settings: 'Saved here.',
  render: 'From the server settings on Render.',
  admin: 'The admin WhatsApp group (the one that gets the LMS alerts).', // 4 Dec: used until another group is chosen
  none: ''
};

function CodeGroup({ settings, onSaved }) {
  const group = settings.codeGroup || { set: false, from: 'none', link: '' };
  const [step, setStep] = useState('idle'); // 'idle' | 'link' | 'code'
  const [link, setLink] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setStep('idle');
    setLink('');
    setChallenge(null);
    setCode('');
    setError('');
  };

  const sendTest = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost('/settings/code-group/start', { link });
      setChallenge(r);
      setStep('code');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const confirm = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost('/settings/code-group/confirm', { challengeId: challenge.challengeId, code });
      reset();
      setBusy(false);
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Card title="WhatsApp code group">
      <div className="ow-form">
        <div>
          {group.set ? (
            <>
              Login codes go to <span className="ow-num">{group.link}</span>
              {GROUP_FROM[group.from] && <div className="ow-small ow-muted">{GROUP_FROM[group.from]}</div>}
            </>
          ) : (
            <Notice tone="red">No code group is set, so no login code can be sent.</Notice>
          )}
        </div>

        {step === 'idle' && (
          <div>
            <Button onClick={() => setStep('link')}>Change the group</Button>
          </div>
        )}

        {step === 'link' && (
          <form className="ow-form" onSubmit={sendTest} noValidate>
            <Field label="New group invite link" hint="A test code goes to the new group. The change is saved only after you type it here.">
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://chat.whatsapp.com/…" autoComplete="off" disabled={busy} autoFocus />
            </Field>
            {error && <Notice tone="red">{error}</Notice>}
            <div className="ow-page-actions">
              <Button kind="primary" type="submit" disabled={busy || !link.trim()}>
                {busy ? 'Sending…' : 'Send a test code'}
              </Button>
              <Button kind="ghost" onClick={reset} disabled={busy}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {step === 'code' && challenge && (
          <form className="ow-form" onSubmit={confirm} noValidate>
            <Notice tone="green">
              {challenge.message}
              {challenge.expiresAt ? ` It works until ${formatTime(challenge.expiresAt)}.` : ''}
            </Notice>
            <Field label="Test code">
              <input
                className="ow-code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="••••••"
                disabled={busy}
                autoFocus
              />
            </Field>
            {error && <Notice tone="red">{error}</Notice>}
            <div className="ow-page-actions">
              <Button kind="primary" type="submit" disabled={busy || code.length !== 6}>
                {busy ? 'Saving…' : 'Save the new group'}
              </Button>
              <Button kind="ghost" onClick={reset} disabled={busy}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

// ---------- backup codes ----------
function BackupCodes() {
  const session = useOwnerData('/session');
  const left = session.data ? session.data.backupCodesLeft : null;
  return (
    <Card title="Backup codes">
      {left === null ? (
        session.error ? <Notice tone="red">{session.error}</Notice> : <Loading />
      ) : left === 0 ? (
        // 4 Dec: the easier start makes no backup codes, so none is not a problem
        <div className="ow-form">
          <div className="ow-stat-value">None</div>
          <p className="ow-small ow-muted">
            Backup codes are only needed on a day WhatsApp does not bring the code. To make 10, run createOwner.js (in the
            server folder) and type YES.
          </p>
        </div>
      ) : (
        <div className="ow-form">
          <div>
            <span className={`ow-stat-value${left <= 2 ? ' ow-red' : ''}`}>{left}</span>
            <span className="ow-muted"> of 10 backup codes left</span>
          </div>
          <p className="ow-small ow-muted">
            Each backup code works once, when WhatsApp does not bring the code. For new ones, run createOwner.js (in the server
            folder) and type YES. The old ones then stop working.
          </p>
        </div>
      )}
    </Card>
  );
}

export default function SettingsScreen({ settings, reloadSettings, notify }) {
  const [version, setVersion] = useState(0); // after a save, the forms start again from the saved values

  if (!settings) return <Loading />;

  const onSaved = async (message) => {
    notify(message);
    await reloadSettings();
    setVersion((v) => v + 1);
  };

  return (
    <>
      <ScreenHead eyebrow="All months" title="Settings" />
      <div className="ow-grid ow-cols-2">
        <MoneySettings key={`money-${version}`} settings={settings} onSaved={onSaved} />
        <Categories key={`cats-${version}`} settings={settings} onSaved={onSaved} />
      </div>
      <div className="ow-grid ow-cols-2">
        <CodeGroup key={`group-${version}`} settings={settings} onSaved={onSaved} />
        <BackupCodes />
      </div>
    </>
  );
}
