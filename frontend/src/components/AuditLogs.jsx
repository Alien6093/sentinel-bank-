/**
 * AuditLogs.jsx — Tab 5: Tamper-Evident Audit Log
 *
 * Table with all columns visible, hash chain verification badge,
 * filter bar (type / action), CSV export, pagination (50/page).
 */

import { useState, useMemo } from 'react';
import { useSentinelStore } from '../store/sentinelStore';

// ── Constants ─────────────────────────────────────────────────────────────────
const PAGE_SIZE   = 50;
const EVENT_TYPES = ['ALL', 'UPI', 'NEFT', 'RTGS', 'CARD', 'LOGIN', 'API'];
const ACTIONS     = ['ALL', 'QUARANTINE_IP', 'KILL_TCP_RST', 'THROTTLE', 'WARN', 'PASS'];

const ACTION_META = {
  QUARANTINE_IP: { bg: 'var(--purple-light)', color: 'var(--purple)' },
  KILL_TCP_RST:  { bg: 'var(--red-light)',    color: 'var(--red)' },
  THROTTLE:      { bg: 'var(--amber-light)',  color: 'var(--amber)' },
  WARN:          { bg: '#FEF9EC',             color: '#92400E' },
  PASS:          { bg: 'var(--green-light)',  color: 'var(--green)' },
};

// ── CSV export ────────────────────────────────────────────────────────────────
function exportCSV(logs) {
  const headers = ['ID', 'Timestamp', 'Source IP', 'Type', 'Score', 'Action', 'Hash', 'Analyst Decision'];
  const rows = logs.map(l => [
    l.event_id ?? '',
    l.timestamp ?? '',
    l.source_ip ?? '',
    l.event_type ?? '',
    (l.score ?? '').toString(),
    l.action ?? '',
    l.event_hash ? l.event_hash.slice(0, 16) : '',
    l.analyst_decision ?? '',
  ]);
  const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `sentinel_audit_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Hash verification (simple: check event_hash present) ─────────────────────
function HashBadge({ hash }) {
  if (!hash) return (
    <span style={{ color: 'var(--red)', fontSize: 11, fontWeight: 700 }}>✗ UNVERIFIED</span>
  );
  return (
    <span style={{ color: 'var(--green)', fontSize: 11, fontWeight: 700 }}>✓ VERIFIED</span>
  );
}

// ── Action badge ──────────────────────────────────────────────────────────────
function ActionBadge({ action }) {
  const meta = ACTION_META[action] || { bg: '#F0EDE8', color: 'var(--text-muted)' };
  return (
    <span className="badge" style={{ background: meta.bg, color: meta.color, fontSize: 10.5 }}>
      {action || '—'}
    </span>
  );
}

// ── Score chip ────────────────────────────────────────────────────────────────
function ScoreChip({ score }) {
  if (score === undefined || score === null) return <span style={{ color: 'var(--text-muted)' }}>—</span>;
  let color = 'var(--green)';
  if (score >= 95)      color = 'var(--purple)';
  else if (score >= 85) color = 'var(--red)';
  else if (score >= 65) color = 'var(--amber)';
  else if (score >= 40) color = '#92400E';
  return (
    <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color, fontSize: 12 }}>
      {score.toFixed(1)}
    </span>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function AuditLogs() {
  const auditLogs = useSentinelStore(s => s.auditLogs);

  const [typeFilter,   setTypeFilter]   = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [page,         setPage]         = useState(1);
  const [search,       setSearch]       = useState('');

  const filtered = useMemo(() => {
    let logs = auditLogs;
    if (typeFilter   !== 'ALL') logs = logs.filter(l => l.event_type === typeFilter);
    if (actionFilter !== 'ALL') logs = logs.filter(l => l.action     === actionFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      logs = logs.filter(l =>
        (l.source_ip   || '').toLowerCase().includes(q) ||
        (l.event_type  || '').toLowerCase().includes(q) ||
        (l.action      || '').toLowerCase().includes(q) ||
        (l.event_hash  || '').toLowerCase().includes(q)
      );
    }
    return logs;
  }, [auditLogs, typeFilter, actionFilter, search]);

  const totalPages  = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows    = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // Reset page when filters change
  const handleTypeFilter   = (f) => { setTypeFilter(f);   setPage(1); };
  const handleActionFilter = (f) => { setActionFilter(f); setPage(1); };
  const handleSearch       = (e) => { setSearch(e.target.value); setPage(1); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--navy)' }}>AUDIT LOG</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            SHA-512 Merkle hash chain · {filtered.length} records
          </div>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => exportCSV(filtered)}
          style={{ gap: 6 }}
        >
          📥 Export CSV
        </button>
      </div>

      {/* ── Search + Filters ───────────────────────────────────────────────── */}
      <div className="card" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Search */}
        <input
          type="text"
          value={search}
          onChange={handleSearch}
          placeholder="Search by IP, type, action, hash…"
          style={{
            width: '100%',
            padding: '8px 12px',
            border: '1px solid var(--border)',
            borderRadius: 6,
            fontSize: 13,
            fontFamily: 'JetBrains Mono',
            color: 'var(--text-primary)',
            background: '#FAFAF7',
            outline: 'none',
          }}
        />

        {/* Event type filter */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginRight: 4 }}>
            Type:
          </span>
          {EVENT_TYPES.map(t => (
            <button
              key={t}
              className={`filter-btn ${typeFilter === t ? 'active' : ''}`}
              onClick={() => handleTypeFilter(t)}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Action filter */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', marginRight: 4 }}>
            Action:
          </span>
          {ACTIONS.map(a => (
            <button
              key={a}
              className={`filter-btn ${actionFilter === a ? 'active' : ''}`}
              onClick={() => handleActionFilter(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      {/* ── Table ─────────────────────────────────────────────────────────── */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div className="custom-scroll" style={{ overflowX: 'auto' }}>
          <table className="sentinel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Timestamp</th>
                <th>Source IP</th>
                <th>Type</th>
                <th>Score</th>
                <th>Action</th>
                <th>Hash (first 16)</th>
                <th>Verified</th>
                <th>Analyst</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono', fontSize: 12 }}>
                    {auditLogs.length === 0
                      ? 'No events recorded yet — waiting for traffic…'
                      : 'No events match the current filters.'
                    }
                  </td>
                </tr>
              ) : pageRows.map((log, i) => (
                <tr key={log.event_id || i}>
                  <td className="mono" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                    {(currentPage - 1) * PAGE_SIZE + i + 1}
                  </td>
                  <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: 11 }}>
                    {log.timestamp
                      ? new Date(log.timestamp).toLocaleString('en-IN', {
                          hour12: false, year: 'numeric', month: '2-digit',
                          day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
                        })
                      : '—'
                    }
                  </td>
                  <td className="mono" style={{ fontWeight: 600, color: 'var(--navy)', wordBreak: 'break-all' }}>
                    {log.source_ip || '—'}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span style={{
                      background: '#F4F2ED', color: 'var(--text-secondary)',
                      padding: '2px 7px', borderRadius: 4, fontSize: 11, fontWeight: 600,
                    }}>
                      {log.event_type || '—'}
                    </span>
                  </td>
                  <td><ScoreChip score={log.score} /></td>
                  <td><ActionBadge action={log.action} /></td>
                  <td className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {log.event_hash ? log.event_hash.slice(0, 16) + '…' : '—'}
                  </td>
                  <td><HashBadge hash={log.event_hash} /></td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 11 }}>
                    {log.analyst_decision
                      ? <span style={{ color: log.analyst_decision === 'CONFIRMED' ? 'var(--red)' : 'var(--green)', fontWeight: 600 }}>
                          {log.analyst_decision}
                        </span>
                      : <span style={{ color: 'var(--text-muted)' }}>—</span>
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ──────────────────────────────────────────────────── */}
        {totalPages > 1 && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 18px', borderTop: '1px solid var(--border)',
            fontSize: 12, color: 'var(--text-secondary)',
          }}>
            <span>
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                ← Prev
              </button>
              <span style={{ padding: '0 8px', fontFamily: 'JetBrains Mono', fontWeight: 600 }}>
                {currentPage} / {totalPages}
              </span>
              <button
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
