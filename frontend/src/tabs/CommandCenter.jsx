/**
 * CommandCenter.jsx — Tab 1: Command Center
 *
 * Layout:
 *   Row 1: 4 KPI cards (TPS, Active Threats, Blocked, Quarantined)
 *   Row 2: Left=Traffic mini-chart (60%), Right=Threat Gauge (40%)
 *   Row 3: Last 5 threats — horizontal compact cards
 */

import { useMemo } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer,
} from 'recharts';
import { useSentinelStore } from '../store/sentinelStore';

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(n) {
  if (n === undefined || n === null) return '—';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'K';
  return String(Math.round(n));
}

function severityColor(action) {
  const m = {
    QUARANTINE_IP: 'var(--purple)',
    KILL_TCP_RST:  'var(--red)',
    THROTTLE:      'var(--amber)',
    WARN:          '#92400E',
    PASS:          'var(--green)',
  };
  return m[action] || 'var(--text-muted)';
}

function severityBg(action) {
  const m = {
    QUARANTINE_IP: 'var(--purple-light)',
    KILL_TCP_RST:  'var(--red-light)',
    THROTTLE:      'var(--amber-light)',
    WARN:          '#FEF9EC',
    PASS:          'var(--green-light)',
  };
  return m[action] || '#F0EDE8';
}

function scoreBarColor(score) {
  if (score >= 95) return 'var(--purple)';
  if (score >= 85) return 'var(--red)';
  if (score >= 65) return 'var(--amber)';
  if (score >= 40) return '#EAB308';
  return 'var(--green)';
}

// ── Threat Gauge ──────────────────────────────────────────────────────────────
function ThreatGauge({ score }) {
  const clamp = Math.max(0, Math.min(100, score || 0));
  // Arc: 0 → 100 maps to 0° → 180° (semi-circle)
  const angle  = (clamp / 100) * 180 - 90; // -90 (left) → +90 (right)
  const rad    = (angle * Math.PI) / 180;
  const cx = 120, cy = 120, r = 85;
  const needleX = cx + r * 0.82 * Math.cos(rad);
  const needleY = cy + r * 0.82 * Math.sin(rad);

  let zoneColor = 'var(--green)';
  if (clamp >= 85) zoneColor = 'var(--red)';
  else if (clamp >= 65) zoneColor = 'var(--amber)';
  else if (clamp >= 40) zoneColor = '#EAB308';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <svg viewBox="0 0 240 140" width="100%" style={{ maxWidth: 260 }}>
        {/* Track arcs */}
        {[
          { start: -180, end: -108, color: '#D1FAE5' },  // 0-39 green zone
          { start: -108, end: -36,  color: '#FEF3C7' },  // 40-64 yellow
          { start: -36,  end: 18,   color: '#FFEDD5' },  // 65-84 orange
          { start: 18,   end: 0,    color: '#FEE2E2' },  // 85-100 red
        ].map(({ start, end, color }, i) => {
          const toXY = (deg) => {
            const r2 = (deg * Math.PI) / 180;
            return [cx + r * Math.cos(r2), cy + r * Math.sin(r2)];
          };
          const [sx, sy] = toXY(start);
          const [ex, ey] = toXY(end);
          return (
            <path
              key={i}
              d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`}
              fill="none"
              stroke={color}
              strokeWidth={20}
            />
          );
        })}
        {/* Zone boundary arcs (colored) */}
        {[
          { start: -180, end: -108, color: 'var(--green)' },
          { start: -108, end: -36,  color: '#EAB308'     },
          { start: -36,  end: 18,   color: 'var(--amber)' },
          { start: 18,   end: 0,    color: 'var(--red)'   },
        ].map(({ start, end, color }, i) => {
          const clampAngle = Math.min((clamp / 100) * 180 - 90, end);
          if (clampAngle <= start) return null;
          const toXY = (deg) => {
            const r2 = (deg * Math.PI) / 180;
            return [cx + r * Math.cos(r2), cy + r * Math.sin(r2)];
          };
          const [sx, sy] = toXY(start);
          const [ex, ey] = toXY(Math.min(clampAngle, end));
          return (
            <path
              key={i}
              d={`M ${sx} ${sy} A ${r} ${r} 0 0 1 ${ex} ${ey}`}
              fill="none"
              stroke={color}
              strokeWidth={20}
              opacity={0.8}
            />
          );
        })}
        {/* Needle */}
        <line
          x1={cx} y1={cy}
          x2={needleX} y2={needleY}
          stroke={zoneColor}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r={6} fill={zoneColor} />
        {/* Center text */}
        <text x={cx} y={cy + 28} textAnchor="middle" fontSize={26} fontWeight={700}
          fontFamily="JetBrains Mono, monospace" fill={zoneColor}>
          {clamp.toFixed(0)}
        </text>
        <text x={cx} y={cy + 44} textAnchor="middle" fontSize={10} fill="var(--text-muted)"
          fontFamily="Inter, sans-serif">
          THREAT SCORE
        </text>
        {/* Labels */}
        <text x={28}  y={132} fontSize={9} fill="var(--green)"  fontFamily="Inter, sans-serif">0</text>
        <text x={90}  y={44}  fontSize={9} fill="#EAB308"        fontFamily="Inter, sans-serif">40</text>
        <text x={144} y={44}  fontSize={9} fill="var(--amber)"   fontFamily="Inter, sans-serif">65</text>
        <text x={196} y={132} fontSize={9} fill="var(--red)"     fontFamily="Inter, sans-serif">100</text>
      </svg>
      <div style={{ display: 'flex', gap: 12, fontSize: 11, flexWrap: 'wrap', justifyContent: 'center' }}>
        {[
          { label: 'Safe', color: 'var(--green)', range: '0–39' },
          { label: 'Warn', color: '#EAB308',      range: '40–64' },
          { label: 'Throttle', color: 'var(--amber)', range: '65–84' },
          { label: 'Critical', color: 'var(--red)',   range: '85+' },
        ].map(({ label, color, range }) => (
          <span key={label} style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
            {label} <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>({range})</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────
function KpiCard({ label, value, valueColor, sub, accent }) {
  return (
    <div className="kpi-card" style={{ flex: 1, borderTop: `3px solid ${accent || 'var(--navy)'}` }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={{ color: valueColor || 'var(--text-primary)' }}>{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

// ── Compact Threat Card ───────────────────────────────────────────────────────
function CompactThreatCard({ threat }) {
  const ts = threat.timestamp
    ? new Date(threat.timestamp).toLocaleTimeString('en-IN', { hour12: false })
    : '—';

  return (
    <div style={{
      minWidth: 260,
      background: 'var(--card)',
      border: '1px solid var(--border)',
      borderLeft: `3px solid ${severityColor(threat.action)}`,
      borderRadius: 8,
      padding: '12px 14px',
      flexShrink: 0,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span className="badge" style={{ background: severityBg(threat.action), color: severityColor(threat.action) }}>
          {threat.action}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono', whiteSpace: 'nowrap' }}>
          {ts}
        </span>
      </div>
      <div style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: 'var(--navy)', marginBottom: 6, wordBreak: 'break-all' }}>
        {threat.source_ip}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="score-bar-track" style={{ flex: 1 }}>
          <div className="score-bar-fill" style={{
            width: `${threat.score || 0}%`,
            background: scoreBarColor(threat.score),
          }} />
        </div>
        <span style={{ fontSize: 12, fontFamily: 'JetBrains Mono', fontWeight: 700, color: scoreBarColor(threat.score), whiteSpace: 'nowrap' }}>
          {(threat.score || 0).toFixed(0)}/100
        </span>
      </div>
    </div>
  );
}

// ── Custom Tooltip ────────────────────────────────────────────────────────────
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
      <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color, fontFamily: 'JetBrains Mono' }}>
          {p.name}: <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function CommandCenter() {
  const { stats, trafficHistory, threatQueue, peakTps } = useSentinelStore();

  const recentThreats = useMemo(
    () => threatQueue.slice(0, 5),
    [threatQueue]
  );

  // Visible traffic window: last 30 points with time label
  const chartData = useMemo(
    () => trafficHistory.filter(p => p.time),
    [trafficHistory]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ── Row 1: KPI Cards ───────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <KpiCard
          label="LIVE TPS"
          value={fmt(stats.tps)}
          accent="var(--navy)"
          sub={`Peak: ${fmt(peakTps)} TPS`}
        />
        <KpiCard
          label="ACTIVE THREATS"
          value={fmt(stats.active_threats)}
          valueColor={stats.active_threats > 0 ? 'var(--red)' : 'var(--text-primary)'}
          accent="var(--red)"
          sub="Score ≥ 40"
        />
        <KpiCard
          label="BLOCKED ATTACKS"
          value={fmt(stats.blocked)}
          valueColor="var(--green)"
          accent="var(--green)"
          sub="Score ≥ 85"
        />
        <KpiCard
          label="QUARANTINED IPs"
          value={fmt(stats.quarantined_ips)}
          valueColor={stats.quarantined_ips > 0 ? 'var(--purple)' : 'var(--text-primary)'}
          accent="var(--purple)"
          sub="Score ≥ 95"
        />
        <KpiCard
          label="TOTAL TX"
          value={fmt(stats.total_tx)}
          accent="var(--gold)"
          sub="Lifetime"
        />
      </div>

      {/* ── Row 2: Traffic Chart + Threat Gauge ────────────────────────────── */}
      <div style={{ display: 'flex', gap: 20, alignItems: 'stretch', flexWrap: 'wrap' }}>

        {/* Traffic chart */}
        <div className="card card-padded" style={{ flex: '3 1 400px', minWidth: 300 }}>
          <div className="section-header">Live Traffic — Last 60 Seconds</div>
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="ccNormalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="var(--navy)" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="var(--navy)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ccAttackGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="var(--red)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--red)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" />
                <XAxis
                  dataKey="time"
                  tick={{ fill: 'var(--text-muted)', fontSize: 9, fontFamily: 'JetBrains Mono' }}
                  interval={9}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--text-muted)', fontSize: 9 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone" dataKey="normal" name="Normal TXN"
                  stroke="var(--navy)" fill="url(#ccNormalGrad)" strokeWidth={2} dot={false}
                />
                <Area
                  type="monotone" dataKey="attack" name="Attack"
                  stroke="var(--red)" fill="url(#ccAttackGrad)" strokeWidth={2} dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 11, color: 'var(--text-secondary)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 12, height: 3, background: 'var(--navy)', borderRadius: 2, display: 'inline-block' }} />
              Normal Traffic
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 12, height: 3, background: 'var(--red)', borderRadius: 2, display: 'inline-block' }} />
              Attack Traffic
            </span>
          </div>
        </div>

        {/* Threat gauge */}
        <div className="card card-padded" style={{ flex: '2 1 260px', minWidth: 260, display: 'flex', flexDirection: 'column' }}>
          <div className="section-header">System Threat Level</div>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: 8 }}>
            <ThreatGauge score={stats.threat_score} />
          </div>
        </div>
      </div>

      {/* ── Row 3: Recent Threats ──────────────────────────────────────────── */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div className="section-header">Recent Threats</div>
        {recentThreats.length === 0 ? (
          <div style={{
            padding: '32px 0',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: 13,
            fontFamily: 'JetBrains Mono',
            border: '1px dashed var(--border)',
            borderRadius: 8,
          }}>
            ✓ No active threats in queue
          </div>
        ) : (
          <div
            className="custom-scroll"
            style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4 }}
          >
            {recentThreats.map((t, i) => (
              <CompactThreatCard key={t.event_id || i} threat={t} />
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
