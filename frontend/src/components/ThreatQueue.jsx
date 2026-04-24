/**
 * ThreatQueue.jsx — Tab 4: Threat Queue (Maker-Checker Workflow)
 *
 * Full-width scrollable list of threat cards.
 * Features: filter bar, full Gemini explanation, score bar, action buttons.
 * No text cutoff — all text wraps properly.
 */

import { useMemo } from 'react';
import { useSentinelStore } from '../store/sentinelStore';

// ── Theme maps ────────────────────────────────────────────────────────────────
const ACTION_META = {
  QUARANTINE_IP: { label: 'QUARANTINE_IP', bg: 'var(--purple-light)', color: 'var(--purple)', border: 'var(--purple)' },
  KILL_TCP_RST:  { label: 'KILL_TCP_RST',  bg: 'var(--red-light)',    color: 'var(--red)',    border: 'var(--red)' },
  THROTTLE:      { label: 'THROTTLE',      bg: 'var(--amber-light)',  color: 'var(--amber)',  border: 'var(--amber)' },
  WARN:          { label: 'WARN',          bg: '#FEF9EC',             color: '#92400E',       border: '#EAB308' },
  PASS:          { label: 'PASS',          bg: 'var(--green-light)',  color: 'var(--green)',  border: 'var(--green)' },
};

const FILTERS = ['ALL', 'QUARANTINE_IP', 'KILL_TCP_RST', 'THROTTLE', 'WARN'];

function scoreBarColor(score) {
  if (score >= 95) return 'var(--purple)';
  if (score >= 85) return 'var(--red)';
  if (score >= 65) return 'var(--amber)';
  if (score >= 40) return '#EAB308';
  return 'var(--green)';
}

// ── Individual threat card ────────────────────────────────────────────────────
function ThreatCard({ threat, onDecide }) {
  const meta = ACTION_META[threat.action] || {
    label: threat.action,
    bg: '#F0EDE8',
    color: 'var(--text-muted)',
    border: 'var(--border)',
  };

  const ts = threat.timestamp
    ? new Date(threat.timestamp).toLocaleTimeString('en-IN', {
        hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : '—';

  const score = threat.score || 0;

  return (
    <div style={{
      background: 'var(--card)',
      border: '1px solid var(--border)',
      borderLeft: `4px solid ${meta.border}`,
      borderRadius: 10,
      padding: 18,
      marginBottom: 14,
      boxShadow: 'var(--shadow-sm)',
    }}>

      {/* ── Header row ─────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge" style={{ background: meta.bg, color: meta.color, fontSize: 12, padding: '3px 10px' }}>
            {meta.label}
          </span>
          <span style={{
            fontFamily: 'JetBrains Mono',
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--navy)',
            wordBreak: 'break-all',
          }}>
            {threat.source_ip}
          </span>
          <span style={{
            background: '#F4F2ED',
            color: 'var(--text-secondary)',
            padding: '2px 8px',
            borderRadius: 4,
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}>
            {threat.event_type}
          </span>
        </div>
        <span style={{
          fontFamily: 'JetBrains Mono',
          fontSize: 11,
          color: 'var(--text-muted)',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          whiteSpace: 'nowrap',
        }}>
          ⏱ {ts}
        </span>
      </div>

      {/* ── Score bar ──────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap', minWidth: 80 }}>
          Threat Score
        </span>
        <div className="score-bar-track" style={{ flex: 1 }}>
          <div className="score-bar-fill" style={{
            width: `${score}%`,
            background: scoreBarColor(score),
          }} />
        </div>
        <span style={{
          fontFamily: 'JetBrains Mono',
          fontSize: 14,
          fontWeight: 700,
          color: scoreBarColor(score),
          minWidth: 60,
          textAlign: 'right',
          whiteSpace: 'nowrap',
        }}>
          {score.toFixed(0)}/100
        </span>
      </div>

      {/* ── Gemini explanation ─────────────────────────────────────────── */}
      <div className="gemini-box" style={{ marginBottom: 14 }}>
        🤖 {threat.gemini_explanation || 'Analyzing threat vector — Gemini XAI processing...'}
      </div>

      {/* ── Event hash ────────────────────────────────────────────────── */}
      {threat.event_hash && (
        <div style={{
          fontFamily: 'JetBrains Mono',
          fontSize: 10,
          color: 'var(--text-muted)',
          background: '#F8F6F0',
          border: '1px solid var(--border)',
          borderRadius: 4,
          padding: '4px 8px',
          marginBottom: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          overflow: 'hidden',
        }}>
          <span style={{ color: 'var(--green)', fontWeight: 700 }}>✓</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            HASH: {threat.event_hash.slice(0, 32)}…
          </span>
        </div>
      )}

      {/* ── Action buttons ─────────────────────────────────────────────── */}
      {threat.analyst_decision ? (
        <div style={{
          padding: '8px 12px',
          background: '#F0FDF4',
          border: '1px solid rgba(27,122,74,0.2)',
          borderRadius: 6,
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--green)',
          textAlign: 'center',
        }}>
          ✓ {threat.analyst_decision} — Decision recorded
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-danger"
            style={{ flex: 1 }}
            onClick={() => onDecide(threat.event_id, 'CONFIRMED')}
          >
            ✓ CONFIRM BLOCK
          </button>
          <button
            className="btn btn-ghost"
            style={{ flex: 1 }}
            onClick={() => onDecide(threat.event_id, 'FALSE_POSITIVE')}
          >
            ✗ FALSE POSITIVE
          </button>
        </div>
      )}

    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function ThreatQueue() {
  const { threatQueue, threatFilter, setThreatFilter, resolveAlert } = useSentinelStore();

  const filtered = useMemo(() => {
    if (threatFilter === 'ALL') return threatQueue;
    return threatQueue.filter(t => t.action === threatFilter);
  }, [threatQueue, threatFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 900, margin: '0 auto' }}>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)' }}>
            ACTION REQUIRED
          </h2>
          {threatQueue.length > 0 && (
            <span className="badge badge-gold" style={{ fontSize: 13, padding: '4px 12px' }}>
              {threatQueue.length} PENDING
            </span>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Showing {filtered.length} of {threatQueue.length}
        </div>
      </div>

      {/* ── Filter bar ────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FILTERS.map(f => (
          <button
            key={f}
            className={`filter-btn ${threatFilter === f ? 'active' : ''}`}
            onClick={() => setThreatFilter(f)}
          >
            {f === 'ALL' ? 'All Actions' : f}
            {f !== 'ALL' && (
              <span style={{ marginLeft: 5, opacity: 0.7 }}>
                ({threatQueue.filter(t => t.action === f).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Threat list ───────────────────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <div style={{
          padding: '60px 0',
          textAlign: 'center',
          color: 'var(--text-muted)',
          fontSize: 14,
          fontFamily: 'JetBrains Mono',
          background: 'var(--card)',
          border: '1px dashed var(--border)',
          borderRadius: 10,
        }}>
          {threatQueue.length === 0
            ? '✓ No active threats in queue — system secure'
            : `No ${threatFilter} threats — try a different filter`
          }
        </div>
      ) : (
        <div className="custom-scroll" style={{ maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 }}>
          {filtered.map((t, i) => (
            <ThreatCard key={t.event_id || i} threat={t} onDecide={resolveAlert} />
          ))}
        </div>
      )}

    </div>
  );
}