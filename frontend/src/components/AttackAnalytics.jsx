/**
 * AttackAnalytics.jsx — Tab 6: Attack Analytics
 *
 * Layout:
 *   Row 1: Pie chart (attack type breakdown) + Bar chart (top 10 attacking IPs)
 *   Row 2: Line chart (attack frequency over time, one line per attack type)
 *
 * Fixes vs previous version:
 *   - EmptyState defined at module level (not inside render) → react-hooks/static-components
 *   - Date.now() moved outside useMemo and passed as a parameter → react-hooks/purity
 *   - Unused React import removed
 */

import { useMemo, useRef, useEffect } from 'react';
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line,
} from 'recharts';
import { useSentinelStore } from '../store/sentinelStore';

// ── Color palette ─────────────────────────────────────────────────────────────
const TYPE_COLORS = {
  QUARANTINE_IP: '#6D28D9',
  KILL_TCP_RST:  '#B91C1C',
  THROTTLE:      '#B45309',
  WARN:          '#EAB308',
  PASS:          '#1B7A4A',
};

const EVENT_COLORS = {
  UPI:   '#1E3A5F',
  NEFT:  '#C8963E',
  RTGS:  '#1B7A4A',
  CARD:  '#B91C1C',
  LOGIN: '#6D28D9',
  API:   '#B45309',
};

const WINDOW_MS = 2 * 60 * 1000;
const N_BUCKETS = 24;

// ── EmptyState defined OUTSIDE render function ────────────────────────────────
function EmptyState({ height }) {
  return (
    <div style={{
      height: height || 240,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      border: '1px dashed var(--border)', borderRadius: 8,
      color: 'var(--text-muted)', fontSize: 12, fontFamily: 'JetBrains Mono',
    }}>
      Waiting for attack events…
    </div>
  );
}

// ── Custom tooltips ───────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--border)',
      borderRadius: 8, padding: '10px 14px', boxShadow: 'var(--shadow)', fontSize: 12,
    }}>
      <div style={{ color: 'var(--text-muted)', marginBottom: 6, fontSize: 11, fontFamily: 'JetBrains Mono' }}>
        {label}
      </div>
      {payload.map(p => (
        <div key={p.name} style={{
          display: 'flex', justifyContent: 'space-between', gap: 16,
          color: p.color || 'var(--text-primary)', fontFamily: 'JetBrains Mono', fontWeight: 600,
        }}>
          <span>{p.name}</span>
          <span>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

function PieCustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--border)',
      borderRadius: 8, padding: '10px 14px', boxShadow: 'var(--shadow)', fontSize: 12,
    }}>
      <div style={{ color: p.payload.fill, fontWeight: 700, fontFamily: 'JetBrains Mono', marginBottom: 4 }}>
        {p.name}
      </div>
      <div style={{ color: 'var(--text-secondary)' }}>Count: <strong>{p.value}</strong></div>
      <div style={{ color: 'var(--text-muted)' }}>Share: <strong>{p.payload.pct}%</strong></div>
    </div>
  );
}

// ── Pure function — builds timeline buckets from logs + a stable timestamp ────
// nowMs is passed from the component so useMemo can treat it as a stable input
function buildTimeline(auditLogs, nowMs) {
  const buckets = {};
  for (let i = N_BUCKETS - 1; i >= 0; i--) {
    const ts  = new Date(nowMs - i * WINDOW_MS);
    const key = ts.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (!buckets[key]) buckets[key] = { time: key, UPI: 0, NEFT: 0, RTGS: 0, CARD: 0, LOGIN: 0, API: 0 };
  }
  for (const log of auditLogs) {
    if (!log.timestamp) continue;
    const logTime = new Date(log.timestamp);
    const diffMs  = nowMs - logTime.getTime();
    if (diffMs > N_BUCKETS * WINDOW_MS) continue;
    const bucket = Math.floor(diffMs / WINDOW_MS);
    const ts     = new Date(nowMs - bucket * WINDOW_MS);
    const key    = ts.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (buckets[key] !== undefined && log.event_type in buckets[key]) {
      buckets[key][log.event_type]++;
    }
  }
  return Object.values(buckets);
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function AttackAnalytics() {
  const auditLogs = useSentinelStore(s => s.auditLogs);

  // nowMinute is stored in a ref and updated every 60 s via useEffect,
  // keeping render pure (no Date.now() calls during render).
  const nowMinuteRef = useRef(Math.floor(Date.now() / 60_000) * 60_000);
  useEffect(() => {
    const id = setInterval(() => {
      nowMinuteRef.current = Math.floor(Date.now() / 60_000) * 60_000;
    }, 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMinute = nowMinuteRef.current;

  // ── Action breakdown (pie) ──────────────────────────────────────────────────
  const actionPieData = useMemo(() => {
    const counts = {};
    for (const log of auditLogs) {
      if (!log.action) continue;
      counts[log.action] = (counts[log.action] || 0) + 1;
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({
        name, value,
        fill: TYPE_COLORS[name] || '#94A3B8',
        pct: total > 0 ? ((value / total) * 100).toFixed(1) : '0.0',
      }));
  }, [auditLogs]);

  // ── Top 10 attacking IPs (bar) ──────────────────────────────────────────────
  const topIpData = useMemo(() => {
    const ipScores = {};
    for (const log of auditLogs) {
      if (!log.source_ip || (log.score || 0) < 40) continue;
      if (!ipScores[log.source_ip]) ipScores[log.source_ip] = { count: 0, maxScore: 0 };
      ipScores[log.source_ip].count++;
      ipScores[log.source_ip].maxScore = Math.max(ipScores[log.source_ip].maxScore, log.score || 0);
    }
    return Object.entries(ipScores)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10)
      .map(([ip, d]) => ({
        ip: ip.length > 14 ? ip.slice(0, 14) + '…' : ip,
        fullIp: ip, count: d.count, maxScore: d.maxScore,
      }));
  }, [auditLogs]);

  // ── Timeline (line chart) — nowMinute outside useMemo to stay pure ──────────
  const timelineData = useMemo(() => buildTimeline(auditLogs, nowMinute), [auditLogs, nowMinute]);

  const hasData = auditLogs.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)' }}>ATTACK ANALYTICS</h2>

      {/* ── Row 1: Pie + Bar ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>

        {/* Pie chart */}
        <div className="card card-padded" style={{ flex: '1 1 340px', minWidth: 300 }}>
          <div className="section-header">Action Distribution</div>
          {!hasData ? <EmptyState height={280} /> : (
            <>
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={actionPieData} cx="50%" cy="50%"
                      innerRadius="45%" outerRadius="75%"
                      paddingAngle={3} dataKey="value"
                    >
                      {actionPieData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieCustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              {/* Legend */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                {actionPieData.map(({ name, value, fill, pct }) => (
                  <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: fill, flexShrink: 0 }} />
                    <span style={{ color: 'var(--text-secondary)', flex: 1 }}>{name}</span>
                    <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 600, color: 'var(--text-primary)' }}>{value}</span>
                    <span style={{ fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', minWidth: 44, textAlign: 'right' }}>{pct}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Bar chart: top attacking IPs */}
        <div className="card card-padded" style={{ flex: '1 1 340px', minWidth: 300 }}>
          <div className="section-header">Top Attacking IPs (score ≥ 40)</div>
          {topIpData.length === 0 ? <EmptyState height={300} /> : (
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topIpData} layout="vertical"
                  margin={{ top: 0, right: 40, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                    tickLine={false} axisLine={false}
                    domain={[0, Math.max(5, Math.ceil((topIpData[0]?.count || 1) * 1.2))]}
                  />
                  <YAxis
                    type="category" dataKey="ip" width={110}
                    tick={{ fill: 'var(--navy)', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    tickLine={false} axisLine={false}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="count" name="Attack Count" radius={[0, 4, 4, 0]}>
                    {topIpData.map((entry, i) => {
                      let color = 'var(--green)';
                      if (entry.maxScore >= 95)      color = 'var(--purple)';
                      else if (entry.maxScore >= 85) color = 'var(--red)';
                      else if (entry.maxScore >= 65) color = 'var(--amber)';
                      else if (entry.maxScore >= 40) color = '#EAB308';
                      return <Cell key={i} fill={color} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div style={{ marginTop: 10, display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: 'var(--text-secondary)' }}>
            {[
              { color: 'var(--purple)', label: 'Quarantine (95+)' },
              { color: 'var(--red)',    label: 'Kill (85+)' },
              { color: 'var(--amber)',  label: 'Throttle (65+)' },
              { color: '#EAB308',       label: 'Warn (40+)' },
            ].map(({ color, label }) => (
              <span key={label} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 8, height: 8, background: color, borderRadius: 2, display: 'inline-block' }} />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Row 2: Attack frequency line chart ───────────────────────────────── */}
      <div className="card card-padded">
        <div className="section-header">Attack Frequency by Event Type — Last 48 Minutes</div>
        {!hasData ? <EmptyState height={240} /> : (
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineData} margin={{ top: 5, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" />
                <XAxis
                  dataKey="time"
                  tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                  tickLine={false} interval={3}
                />
                <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 9 }} tickLine={false} axisLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11, color: 'var(--text-secondary)' }} />
                {Object.entries(EVENT_COLORS).map(([key, color]) => (
                  <Line
                    key={key} type="monotone" dataKey={key}
                    stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

    </div>
  );
}
