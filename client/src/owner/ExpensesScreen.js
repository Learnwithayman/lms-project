// 💼 Item 10 (3 Dec 2026): OWNER PAGE Expenses screen (plan 3d, screen 5).
// - Add an expense: date, category, note, amount in USD, or in EGP with the rate (the rate box starts with the last
//   rate used). The month's list with totals per category, and Void (with a reason).
// - Recurring expenses: list, add, change (amount, day, last month), turn off / on. A change applies to the copies not
//   made yet (the server adds each month's copy).
import React, { useState } from 'react';
import { ownerPost, ownerPut } from './ownerApi';
import { centsToInput, formatUsd } from './money';
import { cairoMonth, defaultDayFor, formatDate, isMonthKey, monthLabel } from './months';
import { Button, Card, Chip, Field, Modal, Money, Notice, Row } from './ui';
import { AmountText, ClosedNotice, MoneyFields, ReasonModal, ScreenHead, ScreenState, useOwnerData } from './forms';

// The categories from Settings, plus "Other" (always allowed)
const categoryList = (categories) => {
  const list = [...(categories || [])];
  if (!list.some((c) => c.toLowerCase() === 'other')) list.push('Other');
  return list;
};

function CategorySelect({ value, setValue, categories, disabled }) {
  const list = categoryList(categories);
  return (
    <Field label="Category">
      <select value={value} onChange={(e) => setValue(e.target.value)} disabled={disabled}>
        {!list.includes(value) && value && <option value={value}>{value}</option>}
        {list.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </Field>
  );
}

// ---------- add an expense ----------
function ExpenseModal({ month, categories, lastRate, onClose, onSaved }) {
  const [date, setDate] = useState(defaultDayFor(month));
  const [category, setCategory] = useState(categoryList(categories)[0]);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState(lastRate || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dateMonth = String(date || '').slice(0, 7);

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await ownerPost('/expenses', { date, category, note, amount, currency, rate: currency === 'EGP' ? rate : '' });
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Add an expense"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-expense-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-expense-form" className="ow-form" onSubmit={save} noValidate>
        <div className="ow-form-row">
          <Field label="Date" hint={isMonthKey(dateMonth) ? `Counted in ${monthLabel(dateMonth)}.` : ''}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busy} />
          </Field>
          <CategorySelect value={category} setValue={setCategory} categories={categories} disabled={busy} />
        </div>
        <MoneyFields
          amount={amount}
          setAmount={setAmount}
          currency={currency}
          setCurrency={setCurrency}
          rate={rate}
          setRate={setRate}
          disabled={busy}
          autoFocus
        />
        <Field label="Note (optional)">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="For example: Zoom, December" disabled={busy} />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---------- add or change a recurring expense ----------
function RecurringModal({ rule, categories, lastRate, onClose, onSaved }) {
  const isNew = !rule;
  const [category, setCategory] = useState(rule ? rule.category : categoryList(categories)[0]);
  const [note, setNote] = useState(rule ? rule.note || '' : '');
  const [amount, setAmount] = useState(rule ? centsToInput(rule.amountCents) : '');
  const [currency, setCurrency] = useState(rule ? rule.currency : 'USD');
  const [rate, setRate] = useState(rule && rule.rate ? rule.rate : lastRate || '');
  const [dayOfMonth, setDayOfMonth] = useState(rule ? String(rule.dayOfMonth) : '1');
  const [fromMonth, setFromMonth] = useState(rule ? rule.fromMonth : cairoMonth());
  const [toMonth, setToMonth] = useState(rule ? rule.toMonth || '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const money = { amount, currency, rate: currency === 'EGP' ? rate : '' };
      const r = isNew
        ? await ownerPost('/recurring', { category, note, ...money, dayOfMonth, fromMonth, toMonth })
        : await ownerPut(`/recurring/${rule.id}`, { ...money, dayOfMonth, toMonth });
      onSaved(r.message || 'Saved.');
      return;
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title={isNew ? 'Add a recurring expense' : `Change: ${rule.category}${rule.note ? ` · ${rule.note}` : ''}`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button kind="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" form="ow-recurring-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="ow-recurring-form" className="ow-form" onSubmit={save} noValidate>
        {isNew && (
          <div className="ow-form-row">
            <CategorySelect value={category} setValue={setCategory} categories={categories} disabled={busy} />
            <Field label="Note (optional)">
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="For example: Zoom" disabled={busy} />
            </Field>
          </div>
        )}
        <MoneyFields
          amount={amount}
          setAmount={setAmount}
          currency={currency}
          setCurrency={setCurrency}
          rate={rate}
          setRate={setRate}
          disabled={busy}
          label="Amount each month"
          autoFocus
        />
        <div className="ow-form-row">
          <Field label="Day of the month" hint="1 to 28">
            <input type="number" min="1" max="28" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)} disabled={busy} />
          </Field>
          {isNew && (
            <Field label="First month">
              <input type="month" value={fromMonth} onChange={(e) => setFromMonth(e.target.value)} placeholder="2026-12" disabled={busy} />
            </Field>
          )}
        </div>
        <Field label="Last month (optional)" hint="Leave it empty if it has no end.">
          <input type="month" value={toMonth} onChange={(e) => setToMonth(e.target.value)} placeholder="2027-06" disabled={busy} />
        </Field>
        <p className="ow-small ow-muted">
          {isNew
            ? "This month's copy is added right away when the rule already applies this month."
            : 'The change applies from the next copy. A copy already made can be voided and added again on its own.'}
        </p>
        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

const ruleMonths = (r) => `From ${monthLabel(r.fromMonth)}${r.toMonth ? ` to ${monthLabel(r.toMonth)}` : ', no end'}`;

// ---------- the screen ----------
export default function ExpensesScreen({ month, notify, go, reloadSettings }) {
  const expenses = useOwnerData('/expenses', { month });
  const recurring = useOwnerData('/recurring');
  const [dialog, setDialog] = useState(null);
  const [busyId, setBusyId] = useState('');

  const saved = (message) => {
    setDialog(null);
    notify(message);
    expenses.reload();
    recurring.reload();
    reloadSettings();
  };

  const setActive = async (rule, active) => {
    setBusyId(rule.id);
    try {
      await ownerPut(`/recurring/${rule.id}`, { active });
      notify(active ? 'Turned on. The next copy is made as usual.' : 'Turned off. No more copies are made.');
      recurring.reload();
      expenses.reload();
    } catch (e) {
      notify(e.message, 'red');
    }
    setBusyId('');
  };

  if (!expenses.data) return <ScreenState error={expenses.error} onRetry={expenses.reload} />;

  const d = expenses.data;
  const closed = d.closed;
  const items = d.items || [];
  const byCategory = [...(d.byCategory || [])].sort((a, b) => b.cents - a.cents);
  const rules = (recurring.data && recurring.data.items) || [];

  return (
    <>
      <ScreenHead eyebrow={monthLabel(month)} title="Expenses" chip={closed ? <Chip tone="gold">Closed</Chip> : null}>
        <Button kind="primary" onClick={() => setDialog({ type: 'add' })} disabled={closed}>
          Add an expense
        </Button>
      </ScreenHead>

      {closed && <ClosedNotice month={month} go={go} />}

      <div className="ow-grid ow-cols-3-1">
        <Card title={`Expenses in ${monthLabel(month)}`}>
          {items.length === 0 ? (
            <div className="ow-empty">No expenses in {monthLabel(month)} yet.</div>
          ) : (
            <div className="ow-table-wrap">
              <table className="ow-table ow-stack">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Note</th>
                    <th className="num">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((e) => (
                    <tr key={e.id} className={e.voided ? 'ow-voided' : ''}>
                      <td className="ow-nowrap" data-label="Date">{formatDate(e.date)}</td>
                      <td data-label="Category">
                        {e.category}
                        {e.recurringId && (
                          <>
                            {' '}
                            <Chip>Recurring</Chip>
                          </>
                        )}
                      </td>
                      <td data-label="Note">
                        {e.note || <span className="ow-muted">—</span>}
                        {e.voided && <div className="ow-small ow-muted">Voided: {e.voidReason}</div>}
                      </td>
                      <td className="num" data-label="Amount">
                        <AmountText item={e} />
                      </td>
                      <td className="ow-cell-actions">
                        {!e.voided && !closed && (
                          <Button kind="danger" onClick={() => setDialog({ type: 'void', item: e })}>
                            Void
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="By category">
          <div className="ow-rows">
            {byCategory.length === 0 && <div className="ow-empty">Nothing yet.</div>}
            {byCategory.map((c) => (
              <Row key={c.category} label={c.category}>
                <Money cents={c.cents} />
              </Row>
            ))}
            <Row label="Total" total>
              <Money cents={d.totalCents} />
            </Row>
          </div>
        </Card>
      </div>

      <Card
        title="Recurring expenses"
        aside={
          <Button kind="link" onClick={() => setDialog({ type: 'recurring' })}>
            + Add recurring
          </Button>
        }
      >
        {!recurring.data ? (
          <ScreenState error={recurring.error} onRetry={recurring.reload} />
        ) : rules.length === 0 ? (
          <div className="ow-empty">No recurring expenses. Add one for things paid every month (Zoom, internet…).</div>
        ) : (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>What</th>
                  <th className="num">Each month</th>
                  <th>Day</th>
                  <th>Months</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id} className={r.active ? '' : 'ow-muted'}>
                    <td data-label="What">
                      {r.category}
                      {r.note && <div className="ow-small ow-muted">{r.note}</div>}
                    </td>
                    <td className="num" data-label="Each month">
                      {r.currency === 'EGP' ? (
                        <>
                          EGP {(r.amountCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          {r.rate && <div className="ow-small ow-muted">at {r.rate}</div>}
                        </>
                      ) : (
                        formatUsd(r.amountCents)
                      )}
                    </td>
                    <td data-label="Day">{r.dayOfMonth}</td>
                    <td data-label="Months">{ruleMonths(r)}</td>
                    <td data-label="Status">{r.active ? <Chip tone="green">On</Chip> : <Chip>Off</Chip>}</td>
                    <td className="ow-cell-actions">
                      <Button onClick={() => setDialog({ type: 'recurring', rule: r })} disabled={busyId === r.id}>
                        Change
                      </Button>
                      <Button kind="ghost" onClick={() => setActive(r, !r.active)} disabled={busyId === r.id}>
                        {r.active ? 'Turn off' : 'Turn on'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {dialog && dialog.type === 'add' && (
        <ExpenseModal month={month} categories={d.categories} lastRate={d.lastRate} onClose={() => setDialog(null)} onSaved={saved} />
      )}
      {dialog && dialog.type === 'recurring' && (
        <RecurringModal rule={dialog.rule} categories={d.categories} lastRate={d.lastRate} onClose={() => setDialog(null)} onSaved={saved} />
      )}
      {dialog && dialog.type === 'void' && (
        <ReasonModal
          title="Void this expense?"
          intro={`${dialog.item.category} · ${formatUsd(dialog.item.usdCents)} on ${formatDate(dialog.item.date)}. It stays in the list, crossed out.${
            dialog.item.recurringId ? " A recurring copy that is voided is not made again for this month." : ''
          }`}
          onConfirm={async (reason) => (await ownerPost(`/expenses/${dialog.item.id}/void`, { reason })).message}
          onClose={() => setDialog(null)}
          onDone={saved}
        />
      )}
    </>
  );
}
