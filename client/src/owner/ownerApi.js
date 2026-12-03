// 💼 Item 10 (3 Dec 2026): OWNER PAGE calls to /api/owner/... with the owner token.
// - The owner token lives only in this browser tab (sessionStorage): closing the tab forgets it, and each tab logs in
//   on its own. It is never put in localStorage and never mixed with the normal LMS login ('token' / 'user').
// - The page never calls the server in the background, so it cannot keep itself logged in: only Ayman's own clicks do.
// - When the server says the owner login ended (401, code OWNER_LOGIN), the token is forgotten and the page goes back
//   to the login, saying why.
import axios from 'axios';
import { friendlyText } from './months';

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const TOKEN_KEY = 'lwaOwnerToken';

// The server saves "last used" at most every 30 seconds, so the page counts its idle time from 30 seconds earlier.
export const SEEN_SLACK_MS = 30 * 1000;

const http = axios.create({ baseURL: `${API_URL}/api/owner`, timeout: 60000 });

let lastUsedAt = 0;
let endedHandler = null;

export const getToken = () => {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || '';
  } catch (e) {
    return '';
  }
};

export const saveToken = (token) => {
  window.sessionStorage.setItem(TOKEN_KEY, token);
  lastUsedAt = Date.now();
};

export const forgetToken = () => {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch (e) {
    // nothing to forget
  }
};

// When this tab last reached the server with the owner token (0 = not yet since the page opened)
export const getLastUsedAt = () => lastUsedAt;

// OwnerApp listens here, to go back to the login when the server ends the session
export const onSessionEnded = (fn) => {
  endedHandler = fn;
};

// Every owner call. Returns the server's JSON, or throws an Error with .status, .code and .data from the server.
export const ownerCall = async (method, path, { body, params } = {}) => {
  const token = getToken();
  try {
    const res = await http.request({
      method,
      url: path,
      data: body,
      params,
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (token) lastUsedAt = Date.now();
    return res.data;
  } catch (err) {
    const status = err.response ? err.response.status : 0;
    const data = (err.response && err.response.data) || {};
    if (status === 401 && data.code === 'OWNER_LOGIN' && token) {
      forgetToken();
      if (endedHandler) endedHandler(data.message || 'Please log in again.');
    }
    let message = typeof data.message === 'string' && data.message ? data.message : '';
    if (!message) {
      message = status
        ? `Something went wrong (error ${status}). Please try again.`
        : 'The server did not answer. Please check the internet connection and try again.';
    }
    const e = new Error(friendlyText(message));
    e.status = status;
    e.code = data.code || '';
    e.data = data.data || null;
    throw e;
  }
};

export const ownerGet = (path, params) => ownerCall('get', path, { params });
export const ownerPost = (path, body) => ownerCall('post', path, { body: body || {} });
export const ownerPut = (path, body) => ownerCall('put', path, { body: body || {} });
