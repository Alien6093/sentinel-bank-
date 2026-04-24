/**
 * NetworkGraph.jsx — Tab 2: Live Transaction Network Graph
 *
 * vis-network force-directed graph + right sidebar threat queue + node detail panel.
 * Node click opens a slide-in panel showing IP details and recent events.
 */

import { useEffect, useRef } from 'react';
import { Network, DataSet } from 'vis-network/standalone/esm/vis-network.js';
import { useSentinelStore } from '../store/sentinelStore';

// ── Theme colours ─────────────────────────────────────────────────────────────
const NODE_COLORS = {
  safe:       { background: '#1B7A4A', border: '#156038', hover: { background: '#1d8a52' } },
  warn:       { background: '#B45309', border: '#924207', hover: { background: '#c95d0a' } },
  critical:   { background: '#B91C1C', border: '#991B1B', hover: { background: '#d01d1d' } },
  quarantine: { background: '#6D28D9', border: '#5B21B6', hover: { background: '#7c3aed' } },
};

const ACTION_META = {
  QUARANTINE_IP: { label: 'QUARANTINE', bg: 'var(--purple-light)', color: 'var(--purple)' },
  KILL_TCP_RST:  { label: 'KILL',       bg: 'var(--red-light)',    color: 'var(--red)' },
  THROTTLE:      { label: 'THROTTLE',   bg: 'var(--amber-light)',  color: 'var(--amber)' },
  WARN:          { label: 'WARN',       bg: '#FEF9EC',             color: '#92400E' },
  PASS:          { label: 'PASS',       bg: 'var(--green-light)',  color: 'var(--green)' },
};

function scoreBarColor(score) {
  if (score >= 95) return 'var(--purple)';
  if (score >= 85) return 'var(--red)';
  if (score >= 65) return 'var(--amber)';
  if (score >= 40) return '#EAB308';
  return 'var(--green)';
}

// ── Threat card (right sidebar) ───────────────────────────────────────────────
function SidebarThreatCard({ threat, onDecide }) {
  const meta = ACTION_META[threat.action] || { label: threat.action, bg: '#F0EDE8', color: 'var(--text-muted)' };
  const ts   = threat.timestamp
    ? new Date(threat.timestamp).toLocaleTimeString('en-IN', { hour12: false })
    : '—';

  return (
    <div style={{
      background: 'var(--card)',
      border: '1px solid var(--border)',
      borderLeft: `3px solid ${meta.color}`,
      borderRadius: 8,
      padding: 14,
      marginBottom: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span className="badge" style={{ background: meta.bg, color: meta.color }}>{meta.label}</span>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono', flexShrink: 0 }}>{ts}</span>
      </div>

      <div style={{ fontFamily: 'JetBrains Mono', fontSize: 12, color: 'var(--navy)', marginBottom: 6, wordBreak: 'break-all' }}>
        {threat.source_ip}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
        Type: <strong>{threat.event_type}</strong>
      </div>

      {/* Score bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <div className="score-bar-track" style={{ flex: 1 }}>
          <div className="score-bar-fill" style={{
            width: `${threat.score || 0}%`,
            background: scoreBarColor(threat.score),
          }} />
        </div>
        <span style={{
          fontSize: 12, fontFamily: 'JetBrains Mono', fontWeight: 700,
          color: scoreBarColor(threat.score), whiteSpace: 'nowrap',
        }}>
          {(threat.score || 0).toFixed(0)}/100
        </span>
      </div>

      {/* Gemini explanation */}
      {threat.gemini_explanation && (
        <div className="gemini-box" style={{ marginBottom: 10, fontSize: 11 }}>
          🤖 {threat.gemini_explanation}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-danger"
          style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}
          onClick={() => onDecide(threat.event_id, 'CONFIRMED')}
        >
          ✓ CONFIRM BLOCK
        </button>
        <button
          className="btn btn-ghost"
          style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}
          onClick={() => onDecide(threat.event_id, 'FALSE_POSITIVE')}
        >
          ✗ FALSE POSITIVE
        </button>
      </div>
    </div>
  );
}

// ── Node detail panel ─────────────────────────────────────────────────────────
function NodePanel({ node, auditLogs, onClose }) {
  if (!node) return null;
  const events = auditLogs.filter(e => e.source_ip === node.id).slice(0, 5);
  const tl = node.threat_level || 'safe';
  const color = NODE_COLORS[tl]?.background || '#999';

  return (
    <div style={{
      position: 'absolute', top: 0, left: 0,
      width: 280, height: '100%',
      background: 'var(--card)',
      borderRight: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg) 0 0 var(--radius-lg)',
      boxShadow: '4px 0 16px rgba(26,26,46,0.08)',
      padding: 20,
      overflowY: 'auto',
      zIndex: 10,
    }} className="custom-scroll">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>Node Detail</span>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: 'var(--text-muted)' }}
        >✕</button>
      </div>

      <div style={{
        background: color, color: '#fff',
        borderRadius: 8, padding: '10px 14px',
        fontFamily: 'JetBrains Mono', fontSize: 13, fontWeight: 600,
        wordBreak: 'break-all', marginBottom: 14,
      }}>
        {node.id}
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 2 }}>
        <div>Threat Level: <strong style={{ color }}>{tl.toUpperCase()}</strong></div>
        <div>Transactions: <strong style={{ color: 'var(--navy)' }}>{node.transaction_count || 0}</strong></div>
      </div>

      {events.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8 }}>
            Recent Events
          </div>
          {events.map((e, i) => (
            <div key={i} style={{
              background: '#FAFAF7', border: '1px solid var(--border)',
              borderRadius: 6, padding: '8px 10px', marginBottom: 6, fontSize: 11,
            }}>
              <div style={{ fontFamily: 'JetBrains Mono', color: 'var(--navy)', marginBottom: 2 }}>
                {e.event_type} — {(e.score || 0).toFixed(1)}
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                {e.timestamp ? new Date(e.timestamp).toLocaleTimeString('en-IN', { hour12: false }) : '—'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function NetworkGraph() {
  const { graphNodes, graphEdges, threatQueue, auditLogs, resolveAlert, selectedNode, selectNode, clearSelectedNode } = useSentinelStore();
  const containerRef = useRef(null);
  const networkRef   = useRef(null);
  const nodesDS      = useRef(null);
  const edgesDS      = useRef(null);

  // Initialise vis-network once
  // Store callbacks in refs so the vis-network click handler can access
  // the latest Zustand actions without putting them in the useEffect dep array
  const selectNodeRef        = useRef(selectNode);
  const clearSelectedNodeRef = useRef(clearSelectedNode);
  useEffect(() => { selectNodeRef.current        = selectNode; },        [selectNode]);
  useEffect(() => { clearSelectedNodeRef.current = clearSelectedNode; }, [clearSelectedNode]);

  useEffect(() => {
    if (!containerRef.current) return;

    nodesDS.current = new DataSet([]);
    edgesDS.current = new DataSet([]);

    const options = {
      nodes: {
        shape: 'dot',
        size: 18,
        font: { color: '#FFFFFF', size: 11, face: 'JetBrains Mono', bold: true },
        borderWidth: 2,
      },
      edges: {
        arrows: { to: { enabled: true, scaleFactor: 0.5 } },
        smooth: { type: 'curvedCW', roundness: 0.2 },
        color: { inherit: false, color: '#CBD5E1', opacity: 0.8 },
        width: 1.5,
      },
      physics: {
        solver: 'barnesHut',
        barnesHut: { gravitationalConstant: -8000, springLength: 140, springConstant: 0.04 },
        stabilization: { iterations: 80 },
      },
      interaction: { hover: true, tooltipDelay: 80, selectConnectedEdges: true },
      background: { color: 'transparent' },
    };

    networkRef.current = new Network(
      containerRef.current,
      { nodes: nodesDS.current, edges: edgesDS.current },
      options
    );

    networkRef.current.on('click', (params) => {
      if (params.nodes.length > 0) {
        const nodeId = params.nodes[0];
        const store  = useSentinelStore.getState();
        const node   = store.graphNodes.find(n => n.id === nodeId);
        if (node) selectNodeRef.current(node);
      } else {
        clearSelectedNodeRef.current();
      }
    });

    return () => { networkRef.current?.destroy(); };
  }, []);

  // Update nodes
  useEffect(() => {
    if (!nodesDS.current) return;
    const visNodes = graphNodes.map(n => ({
      id:    n.id,
      label: n.id,
      color: NODE_COLORS[n.threat_level] || NODE_COLORS.safe,
      title: `${n.id}\nTXN: ${n.transaction_count}\nStatus: ${n.threat_level}`,
      size:  n.threat_level === 'quarantine' ? 28 : n.threat_level === 'critical' ? 24 : 18,
    }));
    nodesDS.current.clear();
    nodesDS.current.add(visNodes);
  }, [graphNodes]);

  // Update edges
  useEffect(() => {
    if (!edgesDS.current) return;
    const visEdges = graphEdges.map((e, i) => ({
      id:    i,
      from:  e.from_node,
      to:    e.to_node,
      color: e.is_threat ? { color: '#B91C1C', opacity: 0.9 } : { color: '#CBD5E1', opacity: 0.6 },
      width: e.is_threat ? 2.5 : 1,
      title: `₹${((e.amount_paise || 0) / 100).toLocaleString('en-IN')} — ${e.event_type}`,
    }));
    edgesDS.current.clear();
    edgesDS.current.add(visEdges);
  }, [graphEdges]);

  return (
    <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>

      {/* ── Graph panel ────────────────────────────────────────────────────── */}
      <div className="card" style={{ flex: '1 1 0', minWidth: 0, position: 'relative', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>
            LIVE TRANSACTION NETWORK
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {graphNodes.length} nodes · {graphEdges.length} edges
          </span>
        </div>

        {/* Node detail panel */}
        {selectedNode && (
          <NodePanel
            node={selectedNode}
            auditLogs={auditLogs}
            onClose={clearSelectedNode}
          />
        )}

        <div ref={containerRef} style={{ height: 580, width: '100%', background: '#FAFAF7' }} />

        {/* Legend */}
        <div style={{
          padding: '10px 18px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          gap: 20,
          flexWrap: 'wrap',
          fontSize: 12,
          color: 'var(--text-secondary)',
        }}>
          {Object.entries(NODE_COLORS).map(([level, colors]) => (
            <span key={level} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{
                width: 10, height: 10, borderRadius: '50%',
                background: colors.background, flexShrink: 0,
              }} />
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </span>
          ))}
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 18, height: 2, background: '#B91C1C', display: 'inline-block' }} />
            Threat edge
          </span>
        </div>
      </div>

      {/* ── Right sidebar: Action Required ─────────────────────────────────── */}
      <div className="card" style={{ width: 340, flexShrink: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{
          padding: '14px 18px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>ACTION REQUIRED</span>
          {threatQueue.length > 0 && (
            <span className="badge badge-gold">{threatQueue.length} PENDING</span>
          )}
        </div>
        <div
          className="custom-scroll"
          style={{ padding: 14, overflowY: 'auto', maxHeight: 640 }}
        >
          {threatQueue.length === 0 ? (
            <div style={{
              padding: '40px 0',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 12,
              fontFamily: 'JetBrains Mono',
              border: '1px dashed var(--border)',
              borderRadius: 8,
            }}>
              ✓ No active threats
            </div>
          ) : (
            threatQueue.map((t, i) => (
              <SidebarThreatCard key={t.event_id || i} threat={t} onDecide={resolveAlert} />
            ))
          )}
        </div>
      </div>

    </div>
  );
}