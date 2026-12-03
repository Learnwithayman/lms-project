// 💼 Item 10 (3 Dec 2026): OWNER DASHBOARD errors and input checks.
// An OwnerError carries a status and a plain-English message that is safe to show on the owner page.

const mongoose = require('mongoose');
const { parseMoney, parseRate, parsePercent } = require('./money');
const { isMonthKey, parseDay } = require('./time');

class OwnerError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.expose = true;
    Object.assign(this, extra);
  }
}

const need = (condition, message, status = 400, extra) => {
  if (!condition) throw new OwnerError(status, message, extra);
};

const isId = (id) => mongoose.Types.ObjectId.isValid(String(id || '')) && String(id).length === 24;

// A positive amount in cents
const amountIn = (value, label = 'Amount') => {
  const cents = parseMoney(value);
  need(cents !== null, `${label}: please type a number, for example 120 or 120.50.`);
  need(cents > 0, `${label} must be more than zero.`);
  return cents;
};

const monthIn = (value, label = 'Month') => {
  need(isMonthKey(value), `${label} must look like 2026-12.`);
  return value;
};

const dayIn = (value, label = 'Date') => {
  if (value === undefined || value === null || value === '') return new Date();
  const d = parseDay(value);
  need(!!d, `${label} is not a valid date.`);
  return d;
};

const rateIn = (value) => {
  const r = parseRate(value);
  need(r !== null, 'Rate: please type the EGP you got for 1 USD, for example 50.2.');
  return r;
};

const percentIn = (value, label = 'Fee') => {
  const bp = parsePercent(value);
  need(bp !== null, `${label} must be a percent between 0 and 100.`);
  return bp;
};

const textIn = (value, max = 200) => String(value === undefined || value === null ? '' : value).trim().slice(0, max);

// Voiding or reopening needs a short reason (kept in the record and the owner log)
const reasonIn = (value) => {
  const reason = textIn(value, 200);
  need(reason.length >= 3, 'Please write a short reason.');
  return reason;
};

// Express error handler for the owner routes: JSON, and never the inner details of a server error
const ownerErrorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err && err.expose) return res.status(err.status || 400).json({ message: err.message, ...(err.code ? { code: err.code } : {}), ...(err.data ? { data: err.data } : {}) });
  console.error('💼 Owner route error:', err && err.message);
  return res.status(500).json({ message: 'Something went wrong on the server. Please try again.' });
};

module.exports = { OwnerError, need, isId, amountIn, monthIn, dayIn, rateIn, percentIn, textIn, reasonIn, ownerErrorHandler };
