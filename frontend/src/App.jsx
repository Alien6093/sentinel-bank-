/**
 * App.jsx — SENTINEL BANKING Main Application Shell
 *
 * Data freshness strategy:
 *   - WebSocket  : instant updates when server pushes events
 *   - pollFromREST (10 s) : full REST refresh — stats, threats, graph
 *   - tick (1 s)          : rolls chart time-axis forward + TPS → normal traffic
 */

import { useEffect } from 'react';
import { useSentinelStore } from './store/sentinelStore';
import { useWebSocket } from './hooks/useWebSocket';

// ── Tab content (eager — all needed for SOC workflow) ────────────────────────
import CommandCenter from './tabs/CommandCenter';
import NetworkGraph from './components/NetworkGraph';
import TrafficChart from './components/TrafficChart';
import ThreatQueue from './components/ThreatQueue';
import AuditLogs from './components/AuditLogs';
import AttackAnalytics from './components/AttackAnalytics';
import SystemHealth from './components/SystemHealth';

// ── Constants ─────────────────────────────────────────────────────────────────
const TABS = [
  'Command Center',
  'Network Graph',
  'Traffic Analytics',
  'Threat Queue',
  'Audit Logs',
  'Attack Analytics',
  'System Health',
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(n) {
  if (n === undefined || n === null) return '—';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(Math.round(n));
}

// ── Sub-components ────────────────────────────────────────────────────────────
function StatBadge({ label, value, valueColor }) {
  return (
    <div className="stat-badge">
      <span className="stat-badge-label">{label}</span>
      <span className="stat-badge-value" style={{ color: valueColor || 'var(--text-primary)' }}>
        {value}
      </span>
    </div>
  );
}

function WsIndicator({ connected }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      padding: '6px 12px',
      background: connected ? 'rgba(27,122,74,0.08)' : 'rgba(185,28,28,0.08)',
      border: `1px solid ${connected ? 'rgba(27,122,74,0.25)' : 'rgba(185,28,28,0.25)'}`,
      borderRadius: 6,
      fontSize: 12,
      fontWeight: 600,
      color: connected ? 'var(--green)' : 'var(--red)',
      whiteSpace: 'nowrap',
    }}>
      <span
        className="pulse-dot"
        style={{
          width: 7, height: 7,
          borderRadius: '50%',
          background: connected ? 'var(--green)' : 'var(--red)',
          display: 'inline-block',
        }}
      />
      {connected ? 'LIVE' : 'RECONNECTING'}
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const {
    stats, activeTab, setTab, handleWsMessage, wsConnected, threatQueue,
    pollFromREST, tick, simulateTick,
  } = useSentinelStore();

  useWebSocket('ws://localhost:8000/ws', handleWsMessage);

  // ── 10-second REST poll: refreshes ALL numbers and graphs ─────────────────
  useEffect(() => {
    pollFromREST();                          // immediate first load
    const id = setInterval(pollFromREST, 10_000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 1-second tick: rolls chart window forward + paints TPS traffic ────────
  useEffect(() => {
    const id = setInterval(tick, 1_000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Simulation tick every 5-10 s: realistic fluctuating traffic ────────
  // Self-rescheduling setTimeout keeps intervals non-metronomic (looks real)
  useEffect(() => {
    simulateTick(); // immediate first paint so numbers never start at 0
    let timerId;
    function scheduleNext() {
      const delay = 2_000 + Math.random() * 2_000; // 2-4 s — smooth seismograph scroll
      timerId = setTimeout(() => { simulateTick(); scheduleNext(); }, delay);
    }
    scheduleNext();
    return () => clearTimeout(timerId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pendingThreats = threatQueue.length;

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg)',
      display: 'flex',
      flexDirection: 'column',
    }}>

      {/* ── Top Navigation Bar ─────────────────────────────────────────────── */}
      <header style={{
        background: 'var(--card)',
        borderBottom: '1px solid var(--border)',
        padding: '0 28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        minHeight: 72,
        boxShadow: 'var(--shadow-sm)',
        position: 'sticky',
        top: 0,
        zIndex: 100,
      }}>

        {/* Brand */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <div style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: 20,
            fontWeight: 700,
            color: 'var(--navy)',
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
          }}>
            ⬡ SENTINEL BANKING
          </div>
          <div style={{
            fontFamily: "'Inter', sans-serif",
            fontSize: 10,
            fontWeight: 600,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--gold)',
            whiteSpace: 'nowrap',
          }}>
            Autonomous Threat Detection Grid V1.0
          </div>
        </div>

        {/* Right: Stats + WS indicator */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <StatBadge label="LIVE TPS" value={fmt(stats.tps)} />
          <StatBadge
            label="ACTIVE THREATS"
            value={fmt(stats.active_threats)}
            valueColor={stats.active_threats > 0 ? 'var(--red)' : 'var(--text-primary)'}
          />
          <StatBadge label="BLOCKED" value={fmt(stats.blocked)} valueColor="var(--green)" />
          <StatBadge label="TOTAL TX" value={fmt(stats.total_tx)} />
          <StatBadge
            label="QUARANTINED"
            value={fmt(stats.quarantined_ips)}
            valueColor={stats.quarantined_ips > 0 ? 'var(--purple)' : 'var(--text-primary)'}
          />
          <WsIndicator connected={wsConnected} />
        </div>
      </header>

      {/* ── Tab Navigation ─────────────────────────────────────────────────── */}
      <div className="tab-bar" style={{ padding: '0 28px' }}>
        {TABS.map((name, i) => (
          <button
            key={name}
            className={`tab-item ${activeTab === i ? 'active' : ''}`}
            onClick={() => setTab(i)}
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
          >
            {name}
            {/* Threat Queue badge */}
            {i === 3 && pendingThreats > 0 && (
              <span style={{
                marginLeft: 7,
                background: 'var(--gold)',
                color: '#fff',
                borderRadius: 10,
                padding: '1px 7px',
                fontSize: 10,
                fontWeight: 700,
                verticalAlign: 'middle',
              }}>
                {pendingThreats}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Tab Content ────────────────────────────────────────────────────── */}
      <main style={{ flex: 1, padding: '24px 28px', overflow: 'auto' }}>
        {/* Tab panels rendered but hidden to preserve state & avoid re-mounts */}
        <div style={{ display: activeTab === 0 ? 'block' : 'none' }}><CommandCenter /></div>
        <div style={{ display: activeTab === 1 ? 'block' : 'none' }}><NetworkGraph /></div>
        <div style={{ display: activeTab === 2 ? 'block' : 'none' }}><TrafficChart /></div>
        <div style={{ display: activeTab === 3 ? 'block' : 'none' }}><ThreatQueue /></div>
        <div style={{ display: activeTab === 4 ? 'block' : 'none' }}><AuditLogs /></div>
        <div style={{ display: activeTab === 5 ? 'block' : 'none' }}><AttackAnalytics /></div>
        <div style={{ display: activeTab === 6 ? 'block' : 'none' }}><SystemHealth /></div>
      </main>

    </div>
  );
}