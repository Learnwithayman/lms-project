// 💼 Item 10 (3 Dec 2026): OWNER PAGE charts on the Overview, for the last 12 months (GET /api/owner/history).
// 1. Income vs expenses vs payroll (bars), with the profit as a line.
// 2. The buffer at the end of each month (owner's pay and bonus are shown when you point at a month).
// Colours: emerald = income (brief); blue and orange for expenses and payroll (checked for colour-blind readers on the
// dark card); the profit line is light; the buffer is gold, as on the Overview. One money axis per chart.
// "Show the numbers" gives the same numbers as a table.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { ownerGet } from './ownerApi';
import { formatUsd } from './money';
import { monthLabel, shortMonthLabel } from './months';
import { Button, Card, Loading, Notice } from './ui';

const SURFACE = '#0D1114'; // the card colour (rings around the dots)
const GRID = '#1F272D';
const BASELINE = '#3A4540';
const TICK = '#8A9690';
const TEXT = '#F5F7F6';

const FLOW = [
  { key: 'income', cents: 'netIncomeCents', label: 'Net income', color: '#14B87A' },
  { key: 'expenses', cents: 'expensesCents', label: 'Expenses', color: '#338CED' },
  { key: 'payroll', cents: 'payrollOwedCents', label: 'Teacher payroll', color: '#E76624' }
];
const PROFIT = { key: 'profit', cents: 'profitCents', label: 'Net profit', color: TEXT };
const BUFFER_COLOR = '#C9A24B';

// Axis money: in full under $10,000, else in thousands ($12K), one style per axis
const axisMoney = (compact) => (value) => {
  const abs = Math.abs(value);
  const text = compact
    ? `$${(abs / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`
    : `$${Math.round(abs).toLocaleString('en-US')}`;
  return value < 0 && abs > 0 ? `−${text}` : text;
};

const tickStyle = { fill: TICK, fontSize: 12 };

const monthTitle = (row, thisMonth) =>
  `${monthLabel(row.month)}${row.month === thisMonth ? ' (so far)' : ''}${row.closed ? ' · closed' : ''}`;

// One tooltip with every series at that month: the value first, the name after it
function TipBox({ active, payload, thisMonth, lines }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload;
  return (
    <div className="ow-chart-tip">
      <div className="ow-chart-tip-title">{monthTitle(row, thisMonth)}</div>
      {lines(row).map((l) => (
        <div className="ow-chart-tip-row" key={l.label}>
          <span className="ow-chart-key" style={{ background: l.color || 'transparent' }} />
          <strong className={`ow-num${l.cents < 0 ? ' ow-red' : ''}`}>{l.cents === null ? '—' : formatUsd(l.cents)}</strong>
          <span className="ow-muted">{l.label}</span>
        </div>
      ))}
    </div>
  );
}

// The value at the end of a line (the latest month only), to the right of its last dot
const endLabel = (lastIndex, cents) => (props) => {
  const { x, y, index } = props;
  if (index !== lastIndex || x === undefined || y === undefined || cents === null || cents === undefined) return null;
  return (
    <text x={x + 10} y={y + 4} textAnchor="start" fill={TEXT} fontSize={12} fontWeight={600} className="ow-num">
      {formatUsd(cents)}
    </text>
  );
};

// Room on the right for that value (only when the chart is wide enough; a phone shows it in the tooltip and the table)
const END_ROOM = 80;
const WIDE_ENOUGH = 480;

function Legend({ items }) {
  return (
    <div className="ow-legend">
      {items.map((s) => (
        <span key={s.key} className="ow-legend-item">
          <span className={s.line ? 'ow-legend-line' : 'ow-legend-swatch'} style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

export default function OverviewCharts({ month, thisMonth, version }) {
  const [months, setMonths] = useState(null);
  const [error, setError] = useState('');
  const [table, setTable] = useState({ flow: false, buffer: false });
  const [width, setWidth] = useState(0);

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await ownerGet('/history', { months: 12 });
      setMonths(r.months || []);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  if (error && !months) {
    return (
      <Card title="The last 12 months">
        <Notice tone="red">{error}</Notice>
        <div style={{ marginTop: 12 }}>
          <Button onClick={load}>Try again</Button>
        </div>
      </Card>
    );
  }
  if (!months) {
    return (
      <Card title="The last 12 months">
        <Loading text="Loading the charts…" />
      </Card>
    );
  }

  const rows = months.map((m) => ({
    month: m.month,
    closed: !!m.closed,
    raw: m,
    income: m.netIncomeCents / 100,
    expenses: m.expensesCents / 100,
    payroll: m.payrollOwedCents / 100,
    profit: m.profitCents / 100,
    buffer: m.bufferEndCents === null || m.bufferEndCents === undefined ? null : m.bufferEndCents / 100
  }));
  const last = rows.length - 1;
  const lastRow = rows[last] || null;
  const picked = rows.some((r) => r.month === month) ? month : null;

  // Axis labels: 'Jan', 'Feb' … with the year on the first month and on each January ('Mar 26', 'Jan 27')
  const firstMonth = rows.length ? rows[0].month : '';
  const monthTick = (key) => (key === firstMonth || String(key).endsWith('-01') ? shortMonthLabel(key) : shortMonthLabel(key).slice(0, 3));

  const flowMax = Math.max(0, ...rows.map((r) => Math.max(Math.abs(r.income), Math.abs(r.expenses), Math.abs(r.payroll), Math.abs(r.profit))));
  const tracked = rows.filter((r) => r.buffer !== null);
  const bufferMax = Math.max(0, ...tracked.map((r) => Math.abs(r.buffer)));
  const bufferBelowZero = tracked.some((r) => r.buffer < 0);
  const lastBufferIndex = tracked.length ? rows.indexOf(tracked[tracked.length - 1]) : -1;

  const flowLines = (row) => [
    ...FLOW.map((s) => ({ label: s.label, color: s.color, cents: row.raw[s.cents] })),
    { label: PROFIT.label, color: PROFIT.color, cents: row.raw.profitCents }
  ];
  const bufferLines = (row) => [
    { label: 'Buffer at the end', color: BUFFER_COLOR, cents: row.raw.bufferEndCents === undefined ? null : row.raw.bufferEndCents },
    { label: "Owner's pay", cents: row.raw.ownerPaidCents },
    { label: 'Bonus', cents: row.raw.bonusPaidCents }
  ];

  const toggle = (which) => setTable((t) => ({ ...t, [which]: !t[which] }));
  const showEnd = width >= WIDE_ENOUGH;
  const margin = { top: 24, right: showEnd ? END_ROOM : 12, bottom: 0, left: 0 };
  const onResize = (w) => setWidth(Math.round(w));

  return (
    <>
      <Card
        title="Income, expenses and payroll · last 12 months"
        aside={
          <Button kind="link" onClick={() => toggle('flow')}>
            {table.flow ? 'Show the chart' : 'Show the numbers'}
          </Button>
        }
      >
        {table.flow ? (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Month</th>
                  {FLOW.map((s) => (
                    <th key={s.key} className="num">
                      {s.label}
                    </th>
                  ))}
                  <th className="num">{PROFIT.label}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month}>
                    <td className="ow-nowrap" data-label="Month">{monthTitle(r, thisMonth)}</td>
                    {FLOW.map((s) => (
                      <td key={s.key} className="num" data-label={s.label}>
                        {formatUsd(r.raw[s.cents])}
                      </td>
                    ))}
                    <td className={`num${r.raw.profitCents < 0 ? ' ow-red' : ''}`} data-label={PROFIT.label}>
                      {formatUsd(r.raw.profitCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <Legend items={[...FLOW, { ...PROFIT, line: true }]} />
            <div className="ow-chart">
              <ResponsiveContainer width="100%" height={290} onResize={onResize}>
                <ComposedChart data={rows} margin={margin} barGap={2} barCategoryGap="14%">
                  <CartesianGrid vertical={false} stroke={GRID} />
                  {picked && <ReferenceArea x1={picked} x2={picked} fill="#FFFFFF" fillOpacity={0.035} ifOverflow="hidden" />}
                  <XAxis
                    dataKey="month"
                    tickFormatter={monthTick}
                    tick={tickStyle}
                    tickLine={false}
                    axisLine={{ stroke: BASELINE }}
                    minTickGap={8}
                  />
                  <YAxis
                    tickFormatter={axisMoney(flowMax >= 10000)}
                    tick={tickStyle}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                  />
                  <ReferenceLine y={0} stroke={BASELINE} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                    content={(p) => <TipBox {...p} thisMonth={thisMonth} lines={flowLines} />}
                    isAnimationActive={false}
                  />
                  {FLOW.map((s) => (
                    <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                  ))}
                  <Line
                    type="linear"
                    dataKey="profit"
                    name={PROFIT.label}
                    stroke={PROFIT.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    dot={{ r: 4, fill: PROFIT.color, stroke: SURFACE, strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: PROFIT.color, stroke: SURFACE, strokeWidth: 2 }}
                    isAnimationActive={false}
                  >
                    {showEnd && <LabelList dataKey="profit" content={endLabel(last, lastRow ? lastRow.raw.profitCents : null)} />}
                  </Line>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
        <p className="ow-small ow-muted" style={{ marginTop: 10 }}>
          Net profit = net income − expenses − teacher payroll. The latest month is counted so far.
        </p>
      </Card>

      <Card
        title="Buffer at the end of each month · last 12 months"
        aside={
          tracked.length > 0 && (
            <Button kind="link" onClick={() => toggle('buffer')}>
              {table.buffer ? 'Show the chart' : 'Show the numbers'}
            </Button>
          )
        }
      >
        {tracked.length === 0 ? (
          <div className="ow-empty">Set your start month, starting buffer and fixed pay in Settings to see the buffer.</div>
        ) : table.buffer ? (
          <div className="ow-table-wrap">
            <table className="ow-table ow-stack">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="num">Buffer at the end</th>
                  <th className="num">Owner&apos;s pay</th>
                  <th className="num">Bonus</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month}>
                    <td className="ow-nowrap" data-label="Month">{monthTitle(r, thisMonth)}</td>
                    <td className={`num${r.buffer !== null && r.buffer < 0 ? ' ow-red' : ''}`} data-label="Buffer at the end">
                      {r.buffer === null ? '—' : formatUsd(r.raw.bufferEndCents)}
                    </td>
                    <td className="num" data-label="Owner's pay">
                      {formatUsd(r.raw.ownerPaidCents)}
                    </td>
                    <td className="num" data-label="Bonus">
                      {formatUsd(r.raw.bonusPaidCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="ow-chart">
            <ResponsiveContainer width="100%" height={240} onResize={onResize}>
              <ComposedChart data={rows} margin={margin}>
                <CartesianGrid vertical={false} stroke={GRID} />
                {picked && <ReferenceArea x1={picked} x2={picked} fill="#FFFFFF" fillOpacity={0.035} ifOverflow="hidden" />}
                <XAxis
                  dataKey="month"
                  tickFormatter={monthTick}
                  tick={tickStyle}
                  tickLine={false}
                  axisLine={{ stroke: BASELINE }}
                  minTickGap={8}
                />
                <YAxis
                  tickFormatter={axisMoney(bufferMax >= 10000)}
                  tick={tickStyle}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  domain={[bufferBelowZero ? 'auto' : 0, 'auto']}
                />
                {bufferBelowZero && <ReferenceLine y={0} stroke="#E5675F" strokeOpacity={0.6} />}
                <Tooltip
                  cursor={{ stroke: BASELINE, strokeWidth: 1 }}
                  content={(p) => <TipBox {...p} thisMonth={thisMonth} lines={bufferLines} />}
                  isAnimationActive={false}
                />
                <Area
                  type="linear"
                  dataKey="buffer"
                  name="Buffer at the end"
                  baseValue={0}
                  stroke={BUFFER_COLOR}
                  strokeWidth={2}
                  fill={BUFFER_COLOR}
                  fillOpacity={0.1}
                  connectNulls={false}
                  dot={{ r: 4, fill: BUFFER_COLOR, fillOpacity: 1, stroke: SURFACE, strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: BUFFER_COLOR, fillOpacity: 1, stroke: SURFACE, strokeWidth: 2 }}
                  isAnimationActive={false}
                >
                  {showEnd && (
                    <LabelList
                      dataKey="buffer"
                      content={endLabel(lastBufferIndex, lastBufferIndex >= 0 ? rows[lastBufferIndex].raw.bufferEndCents : null)}
                    />
                  )}
                </Area>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        {tracked.length > 0 && (
          <p className="ow-small ow-muted" style={{ marginTop: 10 }}>
            Point at a month to see the owner&apos;s pay and bonus taken from it.
          </p>
        )}
      </Card>
    </>
  );
}
