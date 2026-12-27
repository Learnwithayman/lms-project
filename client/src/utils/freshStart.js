import { useEffect, useState } from 'react';
import axios from 'axios';

// 🌱 ITEM 47 step 12 (27 Dec 2026): is the new system ON? { launched, on (for me, a student), choosePassword, testStudents (admin) }.
// Asked once per page and person; the last answer is remembered, so nothing old is seen for a moment after the launch.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const OFF = { launched: false, on: false, choosePassword: false, testStudents: [] };
const KEY = 'freshStart';
const whoami = () => { try { return JSON.parse(localStorage.getItem('user') || '{}')._id || ''; } catch (e) { return ''; } };
const remembered = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || '{}'); return x.who && x.who === whoami() ? { ...OFF, launched: x.launched === true, on: x.on === true } : OFF; } catch (e) { return OFF; } };

let asked = null; // { token, job }
const ask = () => {
  const token = localStorage.getItem('token');
  if (!token) return Promise.resolve(OFF);
  if (asked?.token !== token) {
    const job = axios.get(`${API_URL}/api/fresh-start/me`, { headers: { Authorization: `Bearer ${token}` } }).then(({ data }) => {
      localStorage.setItem(KEY, JSON.stringify({ who: whoami(), launched: data.launched, on: data.on }));
      return { ...OFF, ...data };
    });
    job.catch(() => { asked = null; });
    asked = { token, job };
  }
  return asked.job;
};
export const askAgain = () => { asked = null; };

export function useFreshStart() {
  const [state, setState] = useState(remembered);
  useEffect(() => {
    let alive = true;
    ask().then((x) => { if (alive) setState(x); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return state;
}
