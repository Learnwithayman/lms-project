// 💼 Item 10 (3 Dec 2026): OWNER LOGIN, 2 steps.
// 1. Email + password → the server sends a 6-digit code to the private WhatsApp code group.
// 2. The code (or one of the 10 backup codes) → owner token, kept only in this browser tab.
// Messages show on the page (no pop-ups). The password stays only in this page's memory while the code is waiting
// (so "Send a new code" works) and is cleared after logging in.
import React, { useEffect, useRef, useState } from 'react';
import { ownerPost } from './ownerApi';
import { clockText } from './months';
import { Button, Card, Field, Notice } from './ui';

const RESEND_MS = 60 * 1000; // the server sends a new code at most once a minute

export default function OwnerLogin({ notice, onLoggedIn }) {
  const [step, setStep] = useState('password'); // 'password' | 'code'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [challenge, setChallenge] = useState(null); // { id, expiresAt, sentAt, sent }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [now, setNow] = useState(Date.now());
  const codeRef = useRef(null);

  // The countdown, only while a code is waiting
  useEffect(() => {
    if (step !== 'code') return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    if (step === 'code' && codeRef.current) codeRef.current.focus();
  }, [step, useBackup]);

  const askForCode = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost('/login/start', { email, password });
      setChallenge((prev) => ({
        id: r.challengeId,
        expiresAt: new Date(r.expiresAt).getTime(),
        sentAt: prev && prev.id === r.challengeId ? prev.sentAt : Date.now(),
        sent: !!r.sent
      }));
      setInfo(r.message || '');
      if (!r.sent) setUseBackup(true);
      setCode('');
      setNow(Date.now());
      setStep('code');
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const submitPassword = (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please type the owner email and password.');
      return;
    }
    askForCode();
  };

  const submitCode = async (e) => {
    e.preventDefault();
    const typed = code.trim();
    if (!typed) {
      setError(useBackup ? 'Please type one of your backup codes.' : 'Please type the 6-digit code.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost('/login/verify', { challengeId: challenge.id, code: typed });
      setPassword('');
      setCode('');
      onLoggedIn(r);
      return;
    } catch (err) {
      setError(err.message);
      if (err.code === 'EXPIRED') setChallenge((c) => (c ? { ...c, expiresAt: 0 } : c));
    }
    setBusy(false);
  };

  const startAgain = () => {
    setStep('password');
    setChallenge(null);
    setCode('');
    setInfo('');
    setError('');
    setUseBackup(false);
  };

  const onCodeChange = (e) => {
    const v = e.target.value;
    setCode(useBackup ? v.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 10) : v.replace(/\D/g, '').slice(0, 6));
  };

  const leftMs = challenge ? challenge.expiresAt - now : 0;
  const resendIn = challenge ? challenge.sentAt + RESEND_MS - now : 0;

  return (
    <div className="ow-login">
      <div className="ow-login-box">
        <div className="ow-login-head">
          <div className="ow-eyebrow">Learn With Ayman</div>
          <h1 className="ow-login-title">
            Owner <em>Dashboard</em>
          </h1>
        </div>

        {notice && step === 'password' && (
          <div style={{ marginBottom: 14 }}>
            <Notice>{notice}</Notice>
          </div>
        )}

        {step === 'password' ? (
          <Card>
            <form className="ow-form" onSubmit={submitPassword} noValidate>
              <Field label="Email">
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  autoFocus
                />
              </Field>
              <Field label="Password">
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                />
              </Field>
              {error && <Notice tone="red">{error}</Notice>}
              <Button kind="primary" type="submit" block disabled={busy}>
                {busy ? 'Checking…' : 'Send my code'}
              </Button>
              <p className="ow-small ow-muted">A 6-digit code goes to your private WhatsApp code group.</p>
            </form>
          </Card>
        ) : (
          <Card>
            <form className="ow-form" onSubmit={submitCode} noValidate>
              {info && <Notice tone={challenge && challenge.sent ? 'green' : 'gold'}>{info}</Notice>}
              <Field
                label={useBackup ? 'Backup code' : 'WhatsApp code'}
                hint={useBackup ? 'One of the 10 codes you saved, like ABCD-1234. Each works once.' : undefined}
              >
                <input
                  ref={codeRef}
                  className="ow-code-input"
                  type="text"
                  inputMode={useBackup ? 'text' : 'numeric'}
                  autoComplete="one-time-code"
                  value={code}
                  onChange={onCodeChange}
                  placeholder={useBackup ? 'XXXX-XXXX' : '••••••'}
                  disabled={busy}
                />
              </Field>
              {!useBackup && challenge && (
                <p className="ow-small ow-muted">
                  {leftMs > 0 ? (
                    <>
                      Code works for <span className="ow-num">{clockText(leftMs)}</span>.
                    </>
                  ) : (
                    'This code has expired. Please send a new one.'
                  )}
                </p>
              )}
              {error && <Notice tone="red">{error}</Notice>}
              <Button kind="primary" type="submit" block disabled={busy}>
                {busy ? 'Checking…' : 'Log in'}
              </Button>
            </form>
            <div className="ow-login-foot">
              {!useBackup ? (
                resendIn > 0 ? (
                  <span className="ow-muted">
                    New code in <span className="ow-num">{clockText(resendIn)}</span>
                  </span>
                ) : (
                  <Button kind="link" onClick={askForCode} disabled={busy}>
                    Send a new code
                  </Button>
                )
              ) : (
                <span />
              )}
              <Button
                kind="link"
                onClick={() => {
                  setUseBackup(!useBackup);
                  setCode('');
                  setError('');
                }}
                disabled={busy}
              >
                {useBackup ? 'Use the WhatsApp code' : 'Use a backup code'}
              </Button>
            </div>
            <div className="ow-login-foot">
              <Button kind="link" onClick={startAgain} disabled={busy}>
                ← Start again
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
