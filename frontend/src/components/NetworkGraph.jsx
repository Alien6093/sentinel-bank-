/**
 * NetworkGraph.jsx — Tab 2: Live Transaction Network (SVG-based)
 *
 * Replaced vis-network (silently failed) with a pure SVG force-layout.
 * Layout: BANK_CORE at centre, attacking IPs arranged in concentric rings.
 * Click a node → side panel with IP details + recent events.
 */

import { useMemo } from 'react';
import { useSentinelStore } from '../store/sentinelStore';

// ── Colours ───────────────────────────────────────────────────────────────────
const LEVEL_COLOR = {
  safe:       '#1B7A4A',
  warn:       '#B45309',
  critical:   '#B91C1C',
  quarantine: '#6D28D9',
};

function levelColor(level) { return LEVEL_COLOR[level] || '#1B7A4A'; }

// ── Layout ────────────────────────────────────────────────────────────────────
function computeLayout(nodes, W, H) {
  const cx = W / 2, cy = H / 2;
  const pos = {};

  // BANK_CORE always at centre
  pos['BANK_CORE'] = { x: cx, y: cy };

  const others = nodes.filter(n => n.id !== 'BANK_CORE');
  const ringConfig = [8, 16, 24, 32];
  let placed = 0;
  let ring   = 0;

  while (placed < others.length) {
    const slots  = ringConfig[ring] || 32;
    const radius = Math.min(cx, cy) * (0.30 + ring * 0.22);
    const inRing = Math.min(slots, others.length - placed);
    for (let i = 0; i < inRing; i++) {
      const angle = (i / inRing) * 2 * Math.PI - Math.PI / 2;
      const node  = others[placed];
      pos[node.id] = {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      };
      placed++;
    }
    ring++;
  }
  return pos;
}

// ── Action badge meta ─────────────────────────────────────────────────────────
const ACTION_META = {
  QUARANTINE_IP: { bg:'var(--purple-light)', color:'var(--purple)' },
  KILL_TCP_RST:  { bg:'var(--red-light)',    color:'var(--red)'    },
  THROTTLE:      { bg:'var(--amber-light)',  color:'var(--amber)'  },
  WARN:          { bg:'#FEF9EC',             color:'#92400E'       },
  PASS:          { bg:'var(--green-light)',  color:'var(--green)'  },
};

// ── Node Detail Panel ─────────────────────────────────────────────────────────
function NodePanel({ node, auditLogs, onClose }) {
  if (!node) return null;
  const color  = levelColor(node.threat_level || 'safe');
  const events = auditLogs.filter(e => e.source_ip === node.id).slice(0, 6);

  return (
    <div style={{
      position:'absolute', top:0, left:0, width:260, height:'100%',
      background:'var(--card)', borderRight:'1px solid var(--border)',
      boxShadow:'4px 0 16px rgba(26,26,46,0.1)', padding:20,
      overflowY:'auto', zIndex:10,
    }} className="custom-scroll">
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <span style={{ fontWeight:700, color:'var(--navy)', fontSize:13 }}>Node Detail</span>
        <button onClick={onClose} style={{ background:'none', border:'none', cursor:'pointer', fontSize:16, color:'var(--text-muted)', lineHeight:1 }}>✕</button>
      </div>

      <div style={{ background:color, color:'#fff', borderRadius:8, padding:'10px 14px', fontFamily:'JetBrains Mono', fontSize:13, fontWeight:600, wordBreak:'break-all', marginBottom:12 }}>
        {node.id}
      </div>

      <div style={{ fontSize:12, color:'var(--text-secondary)', lineHeight:2.2, marginBottom:12 }}>
        <div>Level: <strong style={{ color }}>{(node.threat_level||'safe').toUpperCase()}</strong></div>
        <div>Transactions: <strong>{node.transaction_count || 0}</strong></div>
      </div>

      {events.length > 0 && (
        <div>
          <div style={{ fontSize:10, fontWeight:700, letterSpacing:'0.08em', textTransform:'uppercase', color:'var(--text-muted)', marginBottom:8 }}>Recent Events</div>
          {events.map((e, i) => {
            const meta = ACTION_META[e.action] || ACTION_META.PASS;
            return (
              <div key={i} style={{ background:'#FAFAF7', border:'1px solid var(--border)', borderRadius:6, padding:'7px 10px', marginBottom:6, fontSize:11 }}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:3 }}>
                  <span className="badge" style={{ background:meta.bg, color:meta.color, fontSize:9 }}>{e.action}</span>
                  <span style={{ fontFamily:'JetBrains Mono', color:'var(--text-muted)', fontSize:9 }}>
                    {e.timestamp ? new Date(e.timestamp).toLocaleTimeString('en-IN',{hour12:false}) : '—'}
                  </span>
                </div>
                <div style={{ fontFamily:'JetBrains Mono', color:'var(--text-primary)', fontSize:10 }}>
                  {e.event_type} — Score: {(e.score||0).toFixed(1)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Sidebar Threat Card ───────────────────────────────────────────────────────
function SidebarCard({ threat, onDecide }) {
  const meta = ACTION_META[threat.action] || ACTION_META.PASS;
  const score = threat.score || 0;
  const ts = threat.timestamp
    ? new Date(threat.timestamp).toLocaleTimeString('en-IN',{hour12:false})
    : '—';

  let barColor = 'var(--green)';
  if (score >= 95) barColor = 'var(--purple)';
  else if (score >= 85) barColor = 'var(--red)';
  else if (score >= 65) barColor = 'var(--amber)';
  else if (score >= 40) barColor = '#EAB308';

  return (
    <div style={{
      background:'var(--card)', border:'1px solid var(--border)',
      borderLeft:`3px solid ${meta.color}`, borderRadius:8,
      padding:12, marginBottom:10,
    }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:6, marginBottom:6 }}>
        <span className="badge" style={{ background:meta.bg, color:meta.color, fontSize:10 }}>{threat.action}</span>
        <span style={{ fontSize:9, color:'var(--text-muted)', fontFamily:'JetBrains Mono', flexShrink:0 }}>{ts}</span>
      </div>
      <div style={{ fontFamily:'JetBrains Mono', fontSize:11, color:'var(--navy)', marginBottom:6, wordBreak:'break-all' }}>
        {threat.source_ip}
      </div>
      <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
        <div className="score-bar-track" style={{ flex:1 }}>
          <div className="score-bar-fill" style={{ width:`${score}%`, background:barColor }} />
        </div>
        <span style={{ fontSize:11, fontFamily:'JetBrains Mono', fontWeight:700, color:barColor, whiteSpace:'nowrap' }}>
          {score.toFixed(0)}/100
        </span>
      </div>
      {threat.gemini_explanation && (
        <div className="gemini-box" style={{ fontSize:10, marginBottom:8 }}>
          🤖 {threat.gemini_explanation}
        </div>
      )}
      <div style={{ display:'flex', gap:6 }}>
        <button className="btn btn-danger" style={{ flex:1, fontSize:10, padding:'5px 6px' }}
          onClick={() => onDecide(threat.event_id, 'CONFIRMED')}>
          ✓ BLOCK
        </button>
        <button className="btn btn-ghost" style={{ flex:1, fontSize:10, padding:'5px 6px' }}
          onClick={() => onDecide(threat.event_id, 'FALSE_POSITIVE')}>
          ✗ FP
        </button>
      </div>
    </div>
  );
}

// ── SVG Network Graph ─────────────────────────────────────────────────────────
const SVG_W = 700;
const SVG_H = 520;

function NetworkSVG({ nodes, edges, selectedId, onNodeClick }) {
  const pos = useMemo(() => computeLayout(nodes, SVG_W, SVG_H), [nodes]);

  // Filter edges to only those whose nodes exist in positions
  const validEdges = useMemo(
    () => edges.filter(e => pos[e.from_node] && pos[e.to_node]),
    [edges, pos]
  );

  if (nodes.length === 0) {
    return (
      <div style={{
        height: SVG_H, display:'flex', alignItems:'center', justifyContent:'center',
        color:'var(--text-muted)', fontSize:12, fontFamily:'JetBrains Mono',
        border:'1px dashed var(--border)', borderRadius:8, background:'#FAFAF7',
      }}>
        Waiting for transaction data… (start bank_sim.py or run an attack)
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      width="100%" height={SVG_H}
      style={{ background:'#FAFAF7', borderRadius:8, cursor:'default' }}
    >
      <defs>
        <marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0 L0,6 L6,3 z" fill="#CBD5E1" />
        </marker>
        <marker id="arrow-threat" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0 L0,6 L6,3 z" fill="#B91C1C" />
        </marker>
        <filter id="glow">
          <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
          <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      {/* Edges */}
      {validEdges.map((e, i) => {
        const from = pos[e.from_node];
        const to   = pos[e.to_node];
        return (
          <line key={i}
            x1={from.x} y1={from.y}
            x2={to.x}   y2={to.y}
            stroke={e.is_threat ? '#B91C1C' : '#CBD5E1'}
            strokeWidth={e.is_threat ? 2 : 1}
            strokeOpacity={e.is_threat ? 0.85 : 0.45}
            markerEnd={e.is_threat ? 'url(#arrow-threat)' : 'url(#arrow)'}
          />
        );
      })}

      {/* Nodes */}
      {nodes.map((node) => {
        const p     = pos[node.id];
        if (!p) return null;
        const isCore     = node.id === 'BANK_CORE';
        const level      = node.threat_level || 'safe';
        const color      = levelColor(level);
        const r          = isCore ? 22 : level === 'quarantine' ? 16 : level === 'critical' ? 13 : 10;
        const isSelected = selectedId === node.id;

        return (
          <g key={node.id} onClick={() => onNodeClick(node)} style={{ cursor:'pointer' }}>
            {isSelected && (
              <circle cx={p.x} cy={p.y} r={r + 6}
                fill="none" stroke={color} strokeWidth={2} strokeDasharray="4 2" opacity={0.7} />
            )}
            <circle cx={p.x} cy={p.y} r={r}
              fill={color}
              stroke={isCore ? '#1E3A5F' : color}
              strokeWidth={isCore ? 2.5 : 1.5}
              filter={level === 'quarantine' ? 'url(#glow)' : undefined}
            />
            {/* Label */}
            {isCore ? (
              <text x={p.x} y={p.y + 4}
                textAnchor="middle" fontSize={9} fontWeight={700}
                fill="#fff" fontFamily="JetBrains Mono" pointerEvents="none">
                BANK CORE
              </text>
            ) : (
              <text x={p.x} y={p.y + r + 11}
                textAnchor="middle" fontSize={8}
                fill="var(--text-secondary)" fontFamily="JetBrains Mono" pointerEvents="none">
                {node.id.slice(-9)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function NetworkGraph() {
  const { graphNodes, graphEdges, threatQueue, auditLogs, resolveAlert, selectedNode, selectNode, clearSelectedNode } = useSentinelStore();

  return (
    <div style={{ display:'flex', gap:20, alignItems:'flex-start' }}>

      {/* ── Graph Panel ───────────────────────────────────────────────────── */}
      <div className="card" style={{ flex:'1 1 0', minWidth:0, position:'relative', overflow:'hidden' }}>
        <div style={{ padding:'14px 18px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ fontSize:13, fontWeight:700, color:'var(--navy)' }}>LIVE TRANSACTION NETWORK</span>
          <span style={{ fontSize:11, color:'var(--text-muted)' }}>
            {graphNodes.length} nodes · {graphEdges.length} edges
          </span>
        </div>

        {/* Node detail panel */}
        {selectedNode && (
          <NodePanel node={selectedNode} auditLogs={auditLogs} onClose={clearSelectedNode} />
        )}

        <div style={{ padding:14 }}>
          <NetworkSVG
            nodes={graphNodes}
            edges={graphEdges}
            selectedId={selectedNode?.id}
            onNodeClick={(node) => {
              if (selectedNode?.id === node.id) clearSelectedNode();
              else selectNode(node);
            }}
          />
        </div>

        {/* Legend */}
        <div style={{ padding:'10px 18px', borderTop:'1px solid var(--border)', display:'flex', gap:16, flexWrap:'wrap', fontSize:11, color:'var(--text-secondary)' }}>
          {Object.entries(LEVEL_COLOR).map(([level, color]) => (
            <span key={level} style={{ display:'flex', alignItems:'center', gap:5 }}>
              <span style={{ width:9, height:9, borderRadius:'50%', background:color, flexShrink:0 }} />
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </span>
          ))}
          <span style={{ display:'flex', alignItems:'center', gap:5 }}>
            <span style={{ width:18, height:2, background:'#B91C1C', display:'inline-block' }} />
            Threat edge
          </span>
          <span style={{ display:'flex', alignItems:'center', gap:5 }}>
            <span style={{ width:18, height:2, background:'#CBD5E1', display:'inline-block' }} />
            Normal edge
          </span>
        </div>
      </div>

      {/* ── Right sidebar: Threat Queue ───────────────────────────────────── */}
      <div className="card" style={{ width:300, flexShrink:0, display:'flex', flexDirection:'column' }}>
        <div style={{
          padding:'14px 18px', borderBottom:'1px solid var(--border)',
          display:'flex', alignItems:'center', justifyContent:'space-between',
        }}>
          <span style={{ fontSize:13, fontWeight:700, color:'var(--navy)' }}>ACTION REQUIRED</span>
          {threatQueue.length > 0 && (
            <span className="badge badge-gold">{threatQueue.length} PENDING</span>
          )}
        </div>
        <div className="custom-scroll" style={{ padding:14, overflowY:'auto', maxHeight:560 }}>
          {threatQueue.length === 0 ? (
            <div style={{ padding:'36px 0', textAlign:'center', color:'var(--text-muted)', fontSize:12, fontFamily:'JetBrains Mono', border:'1px dashed var(--border)', borderRadius:8 }}>
              ✓ No active threats
            </div>
          ) : (
            threatQueue.map((t, i) => (
              <SidebarCard key={t.event_id || i} threat={t} onDecide={resolveAlert} />
            ))
          )}
        </div>
      </div>

    </div>
  );
}