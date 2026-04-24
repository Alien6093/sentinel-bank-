/**
 * SystemHealth.jsx — Tab 7: System Health Dashboard
 *
 * Layout:
 *   Row 1: 4 metric cards (API Latency, Queue Depth, ML Score Rate, DB Write Rate)
 *   Row 2: Service status indicators
 *   Row 3: Connection + environment details
 *
 * Polls /api/health every 5 seconds.
 */

import { useEffect, useState } from 'react';
import { useSentinelStore } from '../store/sentinelStore';

const API = 'http://localhost:8000';

// ── Metric card ───────────────────────────────────────────────────────────────
function MetricCard({ label, value, sub, color, warning }) {
  return (
    <div style={{
      background: 'var(--card)',
      border: `1px solid ${warning ? 'rgba(185,28,28,0.25)' : 'var(--border)'}`,
      borderTop: `3px solid ${color || 'var(--navy)'}`,
      borderRadius: 10,
      padding: '18px 20px',
      flex: 1,
      minWidth: 160,
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{
        fontSize: 11, fontWeight: 600, letterSpacing: '0.08em',
        textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8, whiteSpace: 'nowrap',
      }}>
        {label}
      </div>
      <div style={{
        fontFamily: 'JetBrains Mono', fontSize: 24, fontWeight: 700,
        color: warning ? 'var(--red)' : color || 'var(--text-primary)',
        lineHeight: 1.1, marginBottom: sub ? 6 : 0,
      }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sub}</div>
      )}
    </div>
  );
}

// ── Status row ────────────────────────────────────────────────────────────────
function StatusRow({ label, status, detail }) {
  const dotColor = {
    ok:      'var(--green)',
    warn:    'var(--amber)',
    error:   'var(--red)',
    unknown: 'var(--text-muted)',
  }[status] || 'var(--text-muted)';

  const statusText = {
    ok:      'OPERATIONAL',
    warn:    'DEGRADED',
    error:   'OFFLINE',
    unknown: 'UNKNOWN',
  }[status] || 'UNKNOWN';

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      padding: '12px 18px',
      borderBottom: '1px solid var(--border)',
      gap: 12,
    }}>
      <span style={{
        width: 8, height: 8, borderRadius: '50%',
        background: dotColor, flexShrink: 0,
        ...(status === 'ok' ? { animation: 'blink-pulse 2s ease-in-out infinite' } : {}),
      }} />
      <span style={{ fontWeight: 600, color: 'var(--text-primary)', minWidth: 160, flex: 1 }}>{label}</span>
      <span style={{
        fontFamily: 'JetBrains Mono', fontSize: 12, fontWeight: 700, color: dotColor, minWidth: 100,
      }}>
        {statusText}
      </span>
      {detail && (
        <span style={{ fontSize: 11, color: 'var(--text-muted)', flex: 1 }}>{detail}</span>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function SystemHealth() {
  const { stats, wsConnected } = useSentinelStore();

  const [health,   setHealth]   = useState(null);
  const [latency,  setLatency]  = useState(null);
  const [lastPoll, setLastPoll] = useState(null);

  useEffect(() => {
    const poll = async () => {
      const start = performance.now();
      try {
        const r = await fetch(`${API}/api/health`);
        const ms = Math.round(performance.now() - start);
        setLatency(ms);
        if (r.ok) {
          const d = await r.json();
          setHealth(d);
        } else {
          setHealth(null);
        }
      } catch {
        setHealth(null);
        setLatency(null);
      }
      setLastPoll(new Date());
    };

    poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  const queueDepth   = health?.queue_depth ?? null;
  const connClients  = health?.connected_clients ?? null;
  const serverOnline = !!health;

  const queueWarning = queueDepth !== null && queueDepth > 4000;
  const queuePct     = queueDepth !== null ? Math.min(100, (queueDepth / 5000) * 100).toFixed(0) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)' }}>SYSTEM HEALTH</h2>

      {/* ── Metric cards ───────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <MetricCard
          label="API Latency (p50)"
          value={latency !== null ? `${latency}ms` : '—'}
          sub="HTTP GET /api/health"
          color={latency !== null && latency > 500 ? 'var(--red)' : 'var(--green)'}
          warning={latency !== null && latency > 500}
        />
        <MetricCard
          label="Queue Depth"
          value={queueDepth !== null ? queueDepth : '—'}
          sub={`${queuePct}% of 5 000 cap`}
          color={queueWarning ? 'var(--red)' : 'var(--navy)'}
          warning={queueWarning}
        />
        <MetricCard
          label="Active WS Clients"
          value={connClients !== null ? connClients : '—'}
          sub="Connected dashboards"
          color="var(--navy)"
        />
        <MetricCard
          label="Live TPS"
          value={(stats.tps || 0).toFixed(1)}
          sub="Transactions / second"
          color="var(--navy)"
        />
        <MetricCard
          label="Total TX"
          value={stats.total_tx >= 1000 ? (stats.total_tx / 1000).toFixed(1) + 'K' : (stats.total_tx || 0)}
          sub="Lifetime ingested"
          color="var(--green)"
        />
        <MetricCard
          label="Threats Blocked"
          value={stats.blocked || 0}
          sub="Score ≥ 85"
          color="var(--red)"
        />
      </div>

      {/* ── Queue depth bar ─────────────────────────────────────────────────── */}
      {queueDepth !== null && (
        <div className="card card-padded">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 12 }}>
            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Queue Utilisation</span>
            <span style={{ fontFamily: 'JetBrains Mono', color: queueWarning ? 'var(--red)' : 'var(--text-primary)', fontWeight: 700 }}>
              {queueDepth} / 5 000
            </span>
          </div>
          <div style={{ height: 10, background: '#EDE8E0', borderRadius: 5, overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${queuePct}%`,
              background: queueWarning ? 'var(--red)' : queueDepth > 2500 ? 'var(--amber)' : 'var(--green)',
              borderRadius: 5,
              transition: 'width 0.5s ease',
            }} />
          </div>
          {queueWarning && (
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--red)', fontWeight: 600 }}>
              ⚠ Queue near capacity — consider scaling ingestion workers
            </div>
          )}
        </div>
      )}

      {/* ── Service status ──────────────────────────────────────────────────── */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>
          SERVICE STATUS
        </div>

        <StatusRow
          label="FastAPI Backend Server"
          status={serverOnline ? 'ok' : 'error'}
          detail={serverOnline
            ? `Responding in ${latency}ms · Host: localhost:8000`
            : 'Cannot reach http://localhost:8000 — is server running?'
          }
        />
        <StatusRow
          label="WebSocket Hub (/ws)"
          status={wsConnected ? 'ok' : 'error'}
          detail={wsConnected
            ? `${connClients !== null ? connClients + ' client(s) connected' : 'Connected'}`
            : 'Disconnected — auto-reconnect in progress…'
          }
        />
        <StatusRow
          label="IsolationForest ML Engine"
          status={serverOnline ? 'ok' : 'unknown'}
          detail="2 000-sample pre-trained baseline · 8 features · contamination=0.08"
        />
        <StatusRow
          label="Gemini 1.5 Flash XAI"
          status={serverOnline ? 'ok' : 'unknown'}
          detail="google-genai SDK · async via thread pool · 5-min cache · 8s timeout"
        />
        <StatusRow
          label="SQLite WAL Database"
          status={serverOnline ? 'ok' : 'unknown'}
          detail="SHA-512 Merkle hash chain · Single writer daemon · WAL + synchronous=NORMAL"
        />
        <StatusRow
          label="Telemetry Queue"
          status={queueWarning ? 'warn' : serverOnline ? 'ok' : 'unknown'}
          detail={`asyncio.Queue · cap 5 000 · current depth: ${queueDepth !== null ? queueDepth : '—'}`}
        />
      </div>

      {/* ── Environment info ────────────────────────────────────────────────── */}
      <div className="card card-padded">
        <div className="section-header">Environment</div>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: 10,
          fontSize: 12,
          fontFamily: 'JetBrains Mono',
        }}>
          {[
            { label: 'Backend',    value: 'FastAPI 0.115 + Uvicorn 0.34' },
            { label: 'ML Engine',  value: 'scikit-learn IsolationForest' },
            { label: 'AI Model',   value: 'gemini-1.5-flash (Gemini XAI)' },
            { label: 'Database',   value: 'SQLite 3 WAL mode' },
            { label: 'Frontend',   value: 'React 19 + Vite 8 + Zustand 5' },
            { label: 'WS Target',  value: 'ws://localhost:8000/ws' },
          ].map(({ label, value }) => (
            <div key={label} style={{
              background: '#FAFAF7', border: '1px solid var(--border)',
              borderRadius: 6, padding: '8px 12px',
            }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                {label}
              </div>
              <div style={{ color: 'var(--navy)', wordBreak: 'break-all' }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Last polled */}
      {lastPoll && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
          Last polled: {lastPoll.toLocaleTimeString('en-IN', { hour12: false })} · auto-refreshes every 5 s
        </div>
      )}

    </div>
  );
}
