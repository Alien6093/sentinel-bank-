/**
 * sentinelStore.js — Zustand global state for Sentinel Banking
 */

import { create } from 'zustand';

const API = 'http://localhost:8000';

export const useSentinelStore = create((set) => ({

  stats: {
    tps: 0,
    active_threats: 0,
    blocked: 0,
    total_tx: 0,
    threat_score: 0,
    quarantined_ips: 0,
  },

  graphNodes: [],
  graphEdges: [],
  threatQueue: [],
  auditLogs: [],
  trafficHistory: Array.from({ length: 60 }, () => ({ time: '', normal: 0, attack: 0 })),
  peakTps: 0,
  totalTxToday: 0,
  wsConnected: false,
  selectedNode: null,
  threatFilter: 'ALL',
  activeTab: 0,

  handleWsMessage: (msg) => {
    switch (msg.type) {

      case '__ws_open__':
        set({ wsConnected: true });
        break;

      case '__ws_close__':
        set({ wsConnected: false });
        break;

      case 'stats': {
        const s = msg.data;
        set(prev => ({
          stats: s,
          peakTps: Math.max(prev.peakTps, s.tps || 0),
          totalTxToday: s.total_tx || prev.totalTxToday,
        }));
        break;
      }

      case 'threat': {
        const threat = { ...msg.data, received_at: new Date().toISOString() };
        set(prev => ({
          threatQueue: [threat, ...prev.threatQueue].slice(0, 100),
          auditLogs:   [threat, ...prev.auditLogs].slice(0, 500),
          trafficHistory: appendTraffic(prev.trafficHistory, 0, 1),
        }));
        break;
      }

      case 'transaction': {
        const tx = msg.data;
        set(prev => ({
          auditLogs: [{ ...tx, score: 0, action: 'PASS' }, ...prev.auditLogs].slice(0, 500),
          trafficHistory: appendTraffic(prev.trafficHistory, 1, 0),
          totalTxToday: prev.totalTxToday + 1,
        }));
        break;
      }

      case 'graph_update': {
        const { nodes: newNodes = [], edges: newEdges = [] } = msg.data;
        set(prev => {
          const nodeMap = new Map(prev.graphNodes.map(n => [n.id, n]));
          newNodes.forEach(n => nodeMap.set(n.id, n));
          return {
            graphNodes: Array.from(nodeMap.values()).slice(-300),
            graphEdges: [...prev.graphEdges, ...newEdges].slice(-600),
          };
        });
        break;
      }

      case 'decision': {
        const { event_id, decision } = msg.data;
        set(prev => ({
          threatQueue: prev.threatQueue.filter(t => t.event_id !== event_id),
          auditLogs: prev.auditLogs.map(t =>
            t.event_id === event_id ? { ...t, analyst_decision: decision } : t
          ),
        }));
        break;
      }

      default:
        break;
    }
  },

  setTab:            (index)  => set({ activeTab: index }),
  setThreatFilter:   (filter) => set({ threatFilter: filter }),
  selectNode:        (node)   => set({ selectedNode: node }),
  clearSelectedNode: ()       => set({ selectedNode: null }),

  resolveAlert: async (event_id, decision) => {
    set(prev => ({
      threatQueue: prev.threatQueue.filter(t => t.event_id !== event_id),
    }));
    try {
      await fetch(`${API}/api/threats/${event_id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id, decision, analyst_id: 'nodal_officer', notes: '' }),
      });
    } catch (e) {
      console.warn('[Store] Could not persist decision:', e);
    }
  },
}));

function appendTraffic(history, normal, attack) {
  const now = new Date();
  const time = now.toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  return [...history.slice(1), { time, normal, attack }];
}