/**
 * CommandCenter.jsx — Tab 1
 * Fixes:
 *   - ThreatGauge needle angle: was (S/100)*180-90, correct is (S/100)*180-180
 *   - Zone arc boundaries corrected to match actual score thresholds
 *   - ViewBox enlarged so score text never clips
 *   - trafficHistory values are now cumulative per-second counts (fixed in store)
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
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(Math.round(n));
}

function severityColor(action) {
  return { QUARANTINE_IP:'var(--purple)', KILL_TCP_RST:'var(--red)',
    THROTTLE:'var(--amber)', WARN:'#92400E', PASS:'var(--green)' }[action] || 'var(--text-muted)';
}
function severityBg(action) {
  return { QUARANTINE_IP:'var(--purple-light)', KILL_TCP_RST:'var(--red-light)',
    THROTTLE:'var(--amber-light)', WARN:'#FEF9EC', PASS:'var(--green-light)' }[action] || '#F0EDE8';
}
function scoreColor(s) {
  if (s >= 95) return 'var(--purple)';
  if (s >= 85) return 'var(--red)';
  if (s >= 65) return 'var(--amber)';
  if (s >= 40) return '#EAB308';
  return 'var(--green)';
}

// ── Threat Gauge (fixed SVG) ──────────────────────────────────────────────────
// Arc geometry:
//   score 0   → angle -180° (left)
//   score 50  → angle  -90° (top)
//   score 100 → angle    0° (right)
//   formula: angleDeg = (score/100)*180 - 180
function ThreatGauge({ score }) {
  const clamp = Math.max(0, Math.min(100, score || 0));

  // SVG dimensions
  const CX = 130, CY = 130, R = 90;

  // angle in degrees for a given score
  const angleDeg = (s) => (s / 100) * 180 - 180;
  const toXY = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return [CX + R * Math.cos(rad), CY + R * Math.sin(rad)];
  };

  // Zone definitions: [scoreStart, scoreEnd, bgColor, fillColor]
  const zones = [
    [0,   40,  '#D1FAE5', 'var(--green)'],
    [40,  65,  '#FEF3C7', '#EAB308'     ],
    [65,  85,  '#FFEDD5', 'var(--amber)'],
    [85,  100, '#FEE2E2', 'var(--red)'  ],
  ];

  const arcPath = (s1, s2) => {
    const [sx, sy] = toXY(angleDeg(s1));
    const [ex, ey] = toXY(angleDeg(s2));
    // sweep=1 = clockwise in SVG, goes from left through top to right
    return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${R} ${R} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  };

  // Needle
  const needleAngle = angleDeg(clamp);
  const needleRad = (needleAngle * Math.PI) / 180;
  const nLen = R * 0.80;
  const nx = CX + nLen * Math.cos(needleRad);
  const ny = CY + nLen * Math.sin(needleRad);

  let zoneColor = 'var(--green)';
  if (clamp >= 85) zoneColor = 'var(--red)';
  else if (clamp >= 65) zoneColor = 'var(--amber)';
  else if (clamp >= 40) zoneColor = '#EAB308';

  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
      {/* viewBox gives extra room so score text never clips */}
      <svg viewBox={`0 0 ${CX*2} ${CY + R + 30}`} width="100%" style={{ maxWidth: 280 }}>

        {/* Background track arcs */}
        {zones.map(([s1, s2, bg], i) => (
          <path key={`bg${i}`} d={arcPath(s1, s2)}
            fill="none" stroke={bg} strokeWidth={22} />
        ))}

        {/* Colored fill arcs — only up to current score */}
        {zones.map(([s1, s2, , fill], i) => {
          if (clamp <= s1) return null;
          const end = Math.min(clamp, s2);
          if (end <= s1) return null;
          return (
            <path key={`fill${i}`} d={arcPath(s1, end)}
              fill="none" stroke={fill} strokeWidth={22} opacity={0.85} />
          );
        })}

        {/* Needle */}
        <line x1={CX} y1={CY} x2={nx.toFixed(2)} y2={ny.toFixed(2)}
          stroke={zoneColor} strokeWidth={3} strokeLinecap="round" />
        <circle cx={CX} cy={CY} r={7} fill={zoneColor} />

        {/* Score label — positioned well below center */}
        <text x={CX} y={CY + 38} textAnchor="middle"
          fontSize={30} fontWeight={700}
          fontFamily="JetBrains Mono, monospace" fill={zoneColor}>
          {clamp.toFixed(0)}
        </text>
        <text x={CX} y={CY + 56} textAnchor="middle"
          fontSize={10} fill="var(--text-muted)" fontFamily="Inter, sans-serif">
          THREAT SCORE / 100
        </text>

        {/* Axis labels */}
        <text x={18}  y={CY + 8} fontSize={9} fill="var(--green)"  fontFamily="Inter">0</text>
        <text x={CX-6}  y={36}     fontSize={9} fill="#EAB308"         fontFamily="Inter">50</text>
        <text x={CX*2-24} y={CY + 8} fontSize={9} fill="var(--red)"    fontFamily="Inter">100</text>
      </svg>

      {/* Legend */}
      <div style={{ display:'flex', gap:10, fontSize:11, flexWrap:'wrap', justifyContent:'center' }}>
        {[
          ['var(--green)', 'Safe', '0–39'],
          ['#EAB308',      'Warn', '40–64'],
          ['var(--amber)', 'Throttle', '65–84'],
          ['var(--red)',   'Critical', '85+'],
        ].map(([color, label, range]) => (
          <span key={label} style={{ display:'flex', alignItems:'center', gap:4, color:'var(--text-secondary)' }}>
            <span style={{ width:8, height:8, borderRadius:'50%', background:color, flexShrink:0 }} />
            {label} <span style={{ color:'var(--text-muted)', fontSize:10 }}>({range})</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ── KPI Card ──────────────────────────────────────────────────────────────────
function KpiCard({ label, value, valueColor, sub, accent }) {
  return (
    <div className="kpi-card" style={{ flex:1, borderTop:`3px solid ${accent || 'var(--navy)'}` }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={{ color: valueColor || 'var(--text-primary)' }}>{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

// ── Compact Recent Threat Card ────────────────────────────────────────────────
function CompactThreatCard({ threat }) {
  const ts = threat.timestamp
    ? new Date(threat.timestamp).toLocaleTimeString('en-IN', { hour12:false })
    : '—';
  const score = threat.score || 0;
  return (
    <div style={{
      minWidth:240, background:'var(--card)', border:'1px solid var(--border)',
      borderLeft:`3px solid ${severityColor(threat.action)}`, borderRadius:8,
      padding:'10px 14px', flexShrink:0,
    }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, marginBottom:6 }}>
        <span className="badge" style={{ background:severityBg(threat.action), color:severityColor(threat.action) }}>
          {threat.action}
        </span>
        <span style={{ fontSize:10, color:'var(--text-muted)', fontFamily:'JetBrains Mono', whiteSpace:'nowrap' }}>{ts}</span>
      </div>
      <div style={{ fontFamily:'JetBrains Mono', fontSize:12, color:'var(--navy)', marginBottom:6, wordBreak:'break-all' }}>
        {threat.source_ip}
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        <div className="score-bar-track" style={{ flex:1 }}>
          <div className="score-bar-fill" style={{ width:`${score}%`, background:scoreColor(score) }} />
        </div>
        <span style={{ fontSize:12, fontFamily:'JetBrains Mono', fontWeight:700, color:scoreColor(score), whiteSpace:'nowrap' }}>
          {score.toFixed(0)}/100
        </span>
      </div>
    </div>
  );
}

// ── Chart Tooltip ─────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:8, padding:'10px 14px', boxShadow:'var(--shadow)', fontSize:12 }}>
      <div style={{ color:'var(--text-muted)', marginBottom:4, fontFamily:'JetBrains Mono', fontSize:10 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color:p.color, fontFamily:'JetBrains Mono' }}>
          {p.name}: <strong>{typeof p.value === 'number' ? p.value.toFixed(1) : p.value}</strong>
        </div>
      ))}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function CommandCenter() {
  const { stats, trafficHistory, threatQueue, peakTps } = useSentinelStore();

  const recentThreats = useMemo(() => threatQueue.slice(0, 5), [threatQueue]);

  // Only show points that have a time label (non-empty slots)
  const chartData = useMemo(
    () => trafficHistory.filter(p => p.time !== ''),
    [trafficHistory]
  );

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>

      {/* ── Row 1: KPI Cards ─────────────────────────────────────────────── */}
      <div style={{ display:'flex', gap:16, flexWrap:'wrap' }}>
        <KpiCard label="LIVE TPS"       value={fmt(stats.tps)}             accent="var(--navy)"   sub={`Peak: ${fmt(peakTps)} TPS`} />
        <KpiCard label="ACTIVE THREATS" value={fmt(stats.active_threats)}  accent="var(--red)"    valueColor={stats.active_threats > 0 ? 'var(--red)' : undefined}    sub="Score ≥ 40" />
        <KpiCard label="BLOCKED ATTACKS" value={fmt(stats.blocked)}        accent="var(--green)"  valueColor="var(--green)"         sub="Score ≥ 85" />
        <KpiCard label="QUARANTINED IPs" value={fmt(stats.quarantined_ips)} accent="var(--purple)" valueColor={stats.quarantined_ips > 0 ? 'var(--purple)' : undefined} sub="Score ≥ 95" />
        <KpiCard label="TOTAL TX"       value={fmt(stats.total_tx)}        accent="var(--gold)"   sub="Lifetime" />
      </div>

      {/* ── Row 2: Traffic Chart + Gauge ─────────────────────────────────── */}
      <div style={{ display:'flex', gap:20, alignItems:'stretch', flexWrap:'wrap' }}>

        <div className="card card-padded" style={{ flex:'3 1 380px', minWidth:280 }}>
          <div className="section-header">Live Traffic — Last 60 Seconds</div>
          <div style={{ height:220 }}>
            {chartData.length === 0 ? (
              <div style={{ height:'100%', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)', fontSize:12, fontFamily:'JetBrains Mono', border:'1px dashed var(--border)', borderRadius:8 }}>
                Waiting for traffic data…
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top:5, right:10, left:-15, bottom:0 }}>
                  <defs>
                    <linearGradient id="ccNorm" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="var(--navy)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--navy)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="ccAtk" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="var(--red)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="var(--red)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDE8E0" />
                  <XAxis dataKey="time" tick={{ fill:'var(--text-muted)', fontSize:9, fontFamily:'JetBrains Mono' }} interval={9} tickLine={false} />
                  <YAxis tick={{ fill:'var(--text-muted)', fontSize:9 }} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="normal" name="Normal TXN" stroke="var(--navy)" fill="url(#ccNorm)" strokeWidth={2} dot={false} />
                  <Area type="monotone" dataKey="attack" name="Attack"     stroke="var(--red)"  fill="url(#ccAtk)"  strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
          <div style={{ display:'flex', gap:16, marginTop:10, fontSize:11, color:'var(--text-secondary)' }}>
            <span style={{ display:'flex', alignItems:'center', gap:5 }}>
              <span style={{ width:12, height:3, background:'var(--navy)', borderRadius:2, display:'inline-block' }} /> Normal Traffic
            </span>
            <span style={{ display:'flex', alignItems:'center', gap:5 }}>
              <span style={{ width:12, height:3, background:'var(--red)', borderRadius:2, display:'inline-block' }} /> Attack Traffic
            </span>
          </div>
        </div>

        <div className="card card-padded" style={{ flex:'2 1 260px', minWidth:260, display:'flex', flexDirection:'column' }}>
          <div className="section-header">System Threat Level</div>
          <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', paddingTop:4 }}>
            <ThreatGauge score={stats.threat_score} />
          </div>
        </div>
      </div>

      {/* ── Row 3: Recent Threats ────────────────────────────────────────── */}
      <div className="card" style={{ padding:'16px 20px' }}>
        <div className="section-header">Recent Threats</div>
        {recentThreats.length === 0 ? (
          <div style={{ padding:'28px 0', textAlign:'center', color:'var(--text-muted)', fontSize:12, fontFamily:'JetBrains Mono', border:'1px dashed var(--border)', borderRadius:8 }}>
            ✓ No active threats in queue
          </div>
        ) : (
          <div className="custom-scroll" style={{ display:'flex', gap:12, overflowX:'auto', paddingBottom:4 }}>
            {recentThreats.map((t, i) => <CompactThreatCard key={t.event_id || i} threat={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}
