/**
 * TrafficChart.jsx — Tab 3: Traffic Analytics
 *
 * Layout:
 *   - Full-width area chart (60-second rolling window, navy + red areas)
 *   - Stats row below: Peak TPS, Avg TPS, Total TX, Attack %
 *   - 24h hourly bar chart (simulated distribution with Indian peak hours annotated)
 */

import { useMemo } from 'react';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, ReferenceLine, Legend,
} from 'recharts';
import { useSentinelStore } from '../store/sentinelStore';

// ── Tooltip ───────────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'var(--card)',
      border: '1px solid var(--border)',
      borderRadius: 8,
      padding: '10px 14px',
      boxShadow: 'var(--shadow)',
      fontSize: 12,
    }}>
      <div style={{ color: 'var(--text-muted)', marginBottom: 6, fontFamily: 'JetBrains Mono', fontSize: 11 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{
          display: 'flex', justifyContent: 'space-between', gap: 16,
          color: p.color, fontFamily: 'JetBrains Mono', fontWeight: 600,
        }}>
          <span>{p.name}</span>
          <span>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Stat mini-card ────────────────────────────────────────────────────────────
function StatMini({ label, value, color }) {
  return (
    <div style={{
      background: 'var(--card)',
      border: '1px solid var(--border)',
      borderRadius: 8,
      padding: '14px 18px',
      flex: 1,
      minWidth: 140,
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ fontFamily: 'JetBrains Mono', fontSize: 22, fontWeight: 700, color: color || 'var(--text-primary)' }}>
        {value}
      </div>
    </div>
  );
}

// ── Indian banking hour profile ───────────────────────────────────────────────
const HOUR_PROFILE = [
  { hour: '00', tps: 3,   label: '' },
  { hour: '01', tps: 2,   label: '' },
  { hour: '02', tps: 1,   label: '' },
  { hour: '03', tps: 1,   label: '' },
  { hour: '04', tps: 2,   label: '' },
  { hour: '05', tps: 5,   label: '' },
  { hour: '06', tps: 10,  label: '' },
  { hour: '07', tps: 22,  label: '' },
  { hour: '08', tps: 40,  label: '' },
  { hour: '09', tps: 60,  label: 'Morning Peak' },
  { hour: '10', tps: 72,  label: 'Peak Trading' },
  { hour: '11', tps: 68,  label: '' },
  { hour: '12', tps: 55,  label: '' },
  { hour: '13', tps: 48,  label: '' },
  { hour: '14', tps: 62,  label: 'Afternoon Peak' },
  { hour: '15', tps: 70,  label: 'NEFT Cutoff' },
  { hour: '16', tps: 64,  label: '' },
  { hour: '17', tps: 55,  label: '' },
  { hour: '18', tps: 60,  label: 'Evening Rush' },
  { hour: '19', tps: 58,  label: '' },
  { hour: '20', tps: 45,  label: '' },
  { hour: '21', tps: 35,  label: '' },
  { hour: '22', tps: 22,  label: '' },
  { hour: '23', tps: 10,  label: '' },
];

function barColor(tps) {
  if (tps >= 65) return 'var(--red)';
  if (tps >= 50) return 'var(--amber)';
  if (tps >= 30) return '#EAB308';
  return 'var(--green)';
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function TrafficChart() {
  const { trafficHistory, stats, peakTps, totalTxToday } = useSentinelStore();

  const chartData = useMemo(() => trafficHistory.filter(p => p.time), [trafficHistory]);

  const avgTps = useMemo(() => {
    const pts = chartData.filter(p => p.normal + p.attack > 0);
    if (!pts.length) return 0;
    return (pts.reduce((s, p) => s + p.normal + p.attack, 0) / pts.length).toFixed(1);
  }, [chartData]);

  const totalAttackPts = chartData.reduce((s, p) => s + p.attack, 0);
  const totalPts       = chartData.reduce((s, p) => s + p.normal + p.attack, 0);
  const attackPct      = totalPts > 0 ? ((totalAttackPts / totalPts) * 100).toFixed(1) : '0.0';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ── Main area chart ──────────────────────────────────────────────── */}
      <div className="card card-padded">
        <div className="section-header">Real-Time Traffic — Last 60 Seconds</div>
        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="tcNormal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="var(--navy)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--navy)" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="tcAttack" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="var(--red)"  stopOpacity={0.4} />
                  <stop offset="95%" stopColor="var(--red)"  stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" />
              <XAxis
                dataKey="time"
                tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                interval={9}
                tickLine={false}
                label={{ value: 'Time (IST)', position: 'insideBottom', offset: -4, fill: 'var(--text-muted)', fontSize: 10 }}
              />
              <YAxis
                tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                label={{ value: 'TPS', angle: -90, position: 'insideLeft', offset: 15, fill: 'var(--text-muted)', fontSize: 10 }}
              />
              <Tooltip content={<ChartTooltip />} />
              <Legend
                wrapperStyle={{ fontSize: 12, color: 'var(--text-secondary)', paddingTop: 10 }}
              />
              <Area
                type="monotone" dataKey="normal" name="Normal Traffic"
                stroke="var(--navy)" fill="url(#tcNormal)" strokeWidth={2} dot={false}
              />
              <Area
                type="monotone" dataKey="attack" name="Attack Traffic"
                stroke="var(--red)"  fill="url(#tcAttack)"  strokeWidth={2} dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Stats row ────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <StatMini label="Peak TPS Today"    value={peakTps.toFixed(1)}  color="var(--navy)" />
        <StatMini label="Avg TPS (Last Min)" value={avgTps}              color="var(--text-primary)" />
        <StatMini
          label="Total TX Today"
          value={totalTxToday >= 1000 ? (totalTxToday / 1000).toFixed(1) + 'K' : String(totalTxToday)}
          color="var(--green)"
        />
        <StatMini
          label="Attack Traffic %"
          value={attackPct + '%'}
          color={parseFloat(attackPct) > 5 ? 'var(--red)' : 'var(--text-primary)'}
        />
        <StatMini
          label="Live TPS"
          value={(stats.tps || 0).toFixed(1)}
          color="var(--navy)"
        />
      </div>

      {/* ── 24h Hourly bar chart ──────────────────────────────────────────── */}
      <div className="card card-padded">
        <div className="section-header">24H Hourly Traffic Distribution (Indian Banking Pattern)</div>
        <div style={{ height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={HOUR_PROFILE} margin={{ top: 5, right: 10, left: -10, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" vertical={false} />
              <XAxis
                dataKey="hour"
                tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                label={{ value: 'Hour (IST 24H)', position: 'insideBottom', offset: -14, fill: 'var(--text-muted)', fontSize: 10 }}
              />
              <YAxis
                tick={{ fill: 'var(--text-muted)', fontSize: 9 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const entry = HOUR_PROFILE.find(h => h.hour === label);
                  return (
                    <div style={{
                      background: 'var(--card)', border: '1px solid var(--border)',
                      borderRadius: 8, padding: '10px 14px', boxShadow: 'var(--shadow)', fontSize: 12,
                    }}>
                      <div style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>
                        {label}:00 IST
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>TPS: <strong>{payload[0]?.value}</strong></div>
                      {entry?.label && (
                        <div style={{ color: 'var(--gold)', fontWeight: 600, marginTop: 4, fontSize: 11 }}>
                          ★ {entry.label}
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              {/* Annotate peak hours */}
              {[9, 10, 14, 15, 18].map(h => (
                <ReferenceLine
                  key={h}
                  x={String(h).padStart(2, '0')}
                  stroke="var(--gold)"
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                />
              ))}
              <Bar dataKey="tps" name="Avg TPS" radius={[4, 4, 0, 0]}>
                {HOUR_PROFILE.map((entry, i) => (
                  <Cell key={i} fill={barColor(entry.tps)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10, fontSize: 11, color: 'var(--text-secondary)' }}>
          {[
            { color: 'var(--green)', label: 'Normal (< 30 TPS)' },
            { color: '#EAB308',       label: 'Elevated (30–49)' },
            { color: 'var(--amber)',  label: 'High (50–64)' },
            { color: 'var(--red)',    label: 'Peak (65+)' },
            { color: 'var(--gold)',   label: '— Peak Hour Marker', line: true },
          ].map(({ color, label, line }) => (
            <span key={label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {line
                ? <span style={{ width: 16, height: 2, background: color, display: 'inline-block' }} />
                : <span style={{ width: 10, height: 10, background: color, borderRadius: 2, display: 'inline-block' }} />
              }
              {label}
            </span>
          ))}
        </div>
      </div>

    </div>
  );
}
