// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD page (/owner), loaded only when /owner is opened (see App.js).
// - No owner token in this tab → the login. A token from earlier in this tab (after Refresh) is checked first.
// - The page is dark, says "Owner · Learn With Ayman" in the tab, and asks search engines not to list it.
// - When the server ends the session (15 minutes without use, 8 hours, logged out), the page goes back to the
//   login and says why.
import React, { useCallback, useEffect, useState } from 'react';
import './owner.css';
import OwnerLogin from './OwnerLogin';
import OwnerShell from './OwnerShell';
import { forgetToken, getToken, onSessionEnded, ownerGet, ownerPost, saveToken } from './ownerApi';
import { Button, Loading, Notice } from './ui';

export default function OwnerApp() {
  const [stage, setStage] = useState(() => (getToken() ? 'checking' : 'login')); // checking | login | in | offline
  const [session, setSession] = useState(null);
  const [message, setMessage] = useState('');

  // Page set-up while the owner page is open
  useEffect(() => {
    const oldTitle = document.title;
    const oldBackground = document.body.style.backgroundColor;
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    document.title = 'Owner · Learn With Ayman';
    document.body.style.backgroundColor = '#07090B';
    return () => {
      document.title = oldTitle;
      document.body.style.backgroundColor = oldBackground;
      robots.remove();
    };
  }, []);

  const endSession = useCallback((reason) => {
    forgetToken();
    setSession(null);
    setMessage(reason || '');
    setStage('login');
  }, []);

  useEffect(() => {
    onSessionEnded(endSession);
    return () => onSessionEnded(null);
  }, [endSession]);

  // Check the token (after logging in, or after Refresh)
  useEffect(() => {
    if (stage !== 'checking') return undefined;
    let gone = false;
    ownerGet('/session')
      .then((s) => {
        if (gone) return;
        setSession(s);
        setMessage('');
        setStage('in');
      })
      .catch((e) => {
        if (gone) return;
        if (e.status === 401) {
          endSession(e.message);
        } else {
          setMessage(e.message);
          setStage('offline');
        }
      });
    return () => {
      gone = true;
    };
  }, [stage, endSession]);

  const loggedIn = (result) => {
    saveToken(result.token);
    setStage('checking');
  };

  const logOut = async () => {
    try {
      await ownerPost('/logout');
    } catch (e) {
      // the token is forgotten below either way
    }
    endSession('You are logged out.');
  };

  let body;
  if (stage === 'login') {
    body = <OwnerLogin notice={message} onLoggedIn={loggedIn} />;
  } else if (stage === 'in' && session) {
    body = <OwnerShell session={session} onLogout={logOut} onEnd={endSession} />;
  } else if (stage === 'offline') {
    body = (
      <div className="ow-login">
        <div className="ow-login-box">
          <Notice tone="red">{message}</Notice>
          <div style={{ marginTop: 14 }}>
            <Button kind="primary" onClick={() => setStage('checking')}>
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  } else {
    body = <Loading text="Opening the owner dashboard…" />;
  }

  return <div className="lwa-owner">{body}</div>;
}
