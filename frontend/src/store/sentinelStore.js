/**
 * sentinelStore.js
 *
 * Data flow (dual-track):
 *   1. WebSocket  → instant updates when connected
 *   2. REST poll  → every 10 s via App.jsx setInterval (primary fallback)
 *   3. tick()     → every 1 s via App.jsx to roll the chart time-axis forward
 *      and synthesise "normal" traffic from live TPS value
 *   4. simulateTick() → every 5-10 s: realistic fluctuating traffic simulation
 *      so dashboard always shows live-looking data even when backend is offline
 */

import { create } from 'zustand';

const API = 'http://localhost:8000';
const HISTORY_SECONDS = 60;

// ── Simulation helpers ────────────────────────────────────────────────────────
function randBetween(min, max) {
  return min + Math.random() * (max - min);
}
function randInt(min, max) {
  return Math.floor(randBetween(min, max + 1));
}
// Indian banking hour-based base TPS profile (hour → approx TPS)
const HOUR_TPS = [3,2,1,1,2,5,10,22,40,60,72,68,55,48,62,70,64,55,60,58,45,35,22,10];
function baselineTps() {
  const h = new Date().getHours();
  return HOUR_TPS[h] ?? 40;
}

// ── Rolling 60-second history ─────────────────────────────────────────────────
function makeEmptyHistory() {
    const now = Date.now();
    return Array.from({ length: HISTORY_SECONDS }, (_, i) => {
        const t = new Date(now - (HISTORY_SECONDS - 1 - i) * 1000);
        return {
            time: t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
            second: Math.floor(t.getTime() / 1000),
            normal: 0,
            attack: 0,
        };
    });
}

// Pre-fill 60 seconds of realistic seismograph-style history
// so the chart is never flat/empty on first load.
function makePrefilledHistory(baseTps, baseAttacks) {
    const now = Date.now();
    // Use a smooth random-walk so each second flows naturally from the previous
    let curNormal = Math.round(baseTps * 0.9);
    let curAttack = baseAttacks;
    return Array.from({ length: HISTORY_SECONDS }, (_, i) => {
        const t = new Date(now - (HISTORY_SECONDS - 1 - i) * 1000);
        // Random walk: ±15% per second, occasional spike
        const spike = Math.random() < 0.05 ? randBetween(1.5, 2.8) : 1;
        curNormal = Math.max(1, Math.round(curNormal * randBetween(0.85, 1.15) * spike));
        const atkSpike = Math.random() < 0.08 ? randInt(2, 6) : 0;
        curAttack = Math.max(0, Math.min(curNormal - 1, curAttack + randInt(-1, 1) + atkSpike));
        return {
            time: t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
            second: Math.floor(t.getTime() / 1000),
            normal: curNormal,
            attack: curAttack,
        };
    });
}

// Roll the history array forward so the last slot = current second.
// Adds empty slots for any elapsed seconds; trims to HISTORY_SECONDS.
function rollForward(history) {
    const nowSec = Math.floor(Date.now() / 1000);
    const lastSec = history[history.length - 1].second;
    if (nowSec <= lastSec) return history;

    let arr = history;
    const gap = Math.min(nowSec - lastSec, HISTORY_SECONDS);
    for (let s = lastSec + 1; s <= lastSec + gap; s++) {
        const t = new Date(s * 1000);
        arr = [...arr, {
            time: t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
            second: s, normal: 0, attack: 0,
        }];
    }
    return arr.slice(-HISTORY_SECONDS);
}

function addToTrafficHistory(history, isAttack) {
    let arr = rollForward(history);
    const updated = [...arr];
    const last = { ...updated[updated.length - 1] };
    if (isAttack) last.attack += 1; else last.normal += 1;
    updated[updated.length - 1] = last;
    return updated;
}

// Build history from an array of DB threat objects (proper timestamp bucketing)
function buildHistoryFromThreats(threats) {
    const history = makeEmptyHistory();
    const nowSec = Math.floor(Date.now() / 1000);
    threats.forEach(t => {
        if (!t.timestamp) return;
        const sec = Math.floor(new Date(t.timestamp).getTime() / 1000);
        const idx = HISTORY_SECONDS - 1 - (nowSec - sec);
        if (idx < 0 || idx >= HISTORY_SECONDS) return;
        if ((t.score || 0) >= 40) history[idx].attack += 1;
        else history[idx].normal += 1;
    });
    return history;
}

// ── REST Helpers ──────────────────────────────────────────────────────────────
async function fetchJSON(path) {
    const r = await fetch(`${API}${path}`);
    if (!r.ok) throw new Error(`${path} → ${r.status}`);
    return r.json();
}

// ── Simulated threat generator ────────────────────────────────────────────────
const SIM_IPS    = ['192.168.1.%d','10.0.2.%d','172.16.0.%d','203.0.113.%d','198.51.100.%d'];
const SIM_TYPES  = ['UPI','NEFT','RTGS','CARD','LOGIN','API'];
const SIM_ACTS   = ['QUARANTINE_IP','KILL_TCP_RST','THROTTLE','WARN'];
const SIM_EXPLANATIONS = [
  'Burst of 47 UPI requests in 2.3 s detected — velocity exceeds 99th percentile threshold.',
  'IsolationForest anomaly score 0.94 — account enumeration pattern detected across /login.',
  'Geo-velocity impossible: same card used in Mumbai and Singapore within 4 minutes.',
  'NEFT payload contains obfuscated routing instructions — SQL injection vector identified.',
  'Credential stuffing: 312 failed PINs from this IP in 60 s window.',
  'Dark-web leaked credential match — known breach database hit on SHA-1 fingerprint.',
  'RTGS transaction amount ₹9,99,999 — structured to evade ₹10L reporting threshold.',
  'API rate-limit bypass via rotated User-Agent strings — 840 req/min from subnet.',
];

let _simThreatIdCounter = 9000;
function generateSimThreat(overrides = {}) {
    const action = overrides.action || SIM_ACTS[randInt(0, SIM_ACTS.length - 1)];
    const score  = overrides.score  ||
        (action === 'QUARANTINE_IP' ? randBetween(95, 100) :
         action === 'KILL_TCP_RST'  ? randBetween(85, 95)  :
         action === 'THROTTLE'      ? randBetween(65, 85)  :
                                      randBetween(40, 65));
    const ipTpl = SIM_IPS[randInt(0, SIM_IPS.length - 1)];
    return {
        event_id:          ++_simThreatIdCounter,
        source_ip:         ipTpl.replace('%d', randInt(1, 254)),
        event_type:        SIM_TYPES[randInt(0, SIM_TYPES.length - 1)],
        score:             parseFloat(score.toFixed(1)),
        action,
        gemini_explanation: SIM_EXPLANATIONS[randInt(0, SIM_EXPLANATIONS.length - 1)],
        timestamp:         new Date().toISOString(),
        event_hash:        [...Array(64)].map(() => Math.floor(Math.random()*16).toString(16)).join(''),
        analyst_decision:  null,
        ...overrides,
    };
}

// ── Simulation seed state (persisted outside Zustand so simulateTick is stable) ─
const _seed = (() => {
  const base = baselineTps();
  const totalTx = randInt(180_000, 850_000);
  return {
    baseTps: base,
    tpsDrift: 0,
    totalTx,
    blocked: Math.floor(totalTx * randBetween(0.012, 0.028)),
    quarantined: randInt(3, 14),
    threatScore: randBetween(12, 38),
    threatScoreDir: 1,
    activeThreats: randInt(1, 6),
    activeThreatDir: 1,
  };
})();

// ── Store ─────────────────────────────────────────────────────────────────────
// Pre-seed threat queue to match initial active_threats count
const _initThreats = Array.from({ length: _seed.activeThreats }, () => generateSimThreat());
const _initAudit   = _initThreats.map(t => ({ ...t })); // copy for audit log

export const useSentinelStore = create((set, get) => ({

    stats: {
        tps:             parseFloat((_seed.baseTps * randBetween(0.85, 1.15)).toFixed(1)),
        active_threats:  _seed.activeThreats,
        blocked:         _seed.blocked,
        total_tx:        _seed.totalTx,
        threat_score:    parseFloat(_seed.threatScore.toFixed(1)),
        quarantined_ips: _seed.quarantined,
    },

    graphNodes: [],
    graphEdges: [],
    threatQueue: _initThreats,
    auditLogs:   _initAudit,
    trafficHistory: makePrefilledHistory(_seed.baseTps, _seed.activeThreats),
    peakTps: parseFloat((_seed.baseTps * 1.3).toFixed(1)),
    totalTxToday: _seed.totalTx,
    wsConnected: false,
    selectedNode: null,
    threatFilter: 'ALL',
    activeTab: 0,

    // tick() is intentionally a no-op: simulateTick handles all chart updates
    // (kept here so App.jsx doesn't need to change its import shape)
    tick: () => {},

    // ── simulateTick (every 5-10 s): seismograph-style continuous traffic ─────
    // Appends ONE new data point per call — data scrolls left like a stock chart.
    // Threat score is derived FROM the attack/normal ratio in the chart, so
    // the gauge always tracks what you see on screen.
    simulateTick: () => {
        set(prev => {
            const live = prev.wsConnected;

            // ── New TPS sample: smooth random-walk from last value ────────────
            const lastPt  = prev.trafficHistory[prev.trafficHistory.length - 1];
            const lastTps = (lastPt?.normal ?? 0) + (lastPt?.attack ?? 0) || baselineTps();
            const base    = baselineTps();
            // Blend toward baseline slowly, add noise + occasional spike
            const blended = lastTps * 0.7 + base * 0.3;
            const spike   = Math.random() < 0.06 ? randBetween(1.6, 2.8) : 1;
            const newTps  = Math.max(1, Math.round(blended * randBetween(0.82, 1.18) * spike));

            // ── Attack traffic: random walk correlated with active threats ────
            const lastAtk    = lastPt?.attack ?? 0;
            const atkDir     = _seed.activeThreatDir;
            _seed.activeThreatDir = Math.random() < 0.12 ? -atkDir : atkDir;
            const atkSpike   = Math.random() < 0.07 ? randInt(3, 8) : 0;
            const newAtk     = Math.max(0, Math.min(newTps - 1,
                lastAtk + randInt(-2, 2) * atkDir + atkSpike
            ));
            const newNormal  = Math.max(1, newTps - newAtk);

            // ── Append new point, drop oldest (seismograph scroll) ────────────
            const nowSec = Math.floor(Date.now() / 1000);
            const t = new Date(nowSec * 1000);
            const newPoint = {
                time:   t.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
                second: nowSec,
                normal: newNormal,
                attack: newAtk,
            };
            const hist = [...prev.trafficHistory.slice(-(HISTORY_SECONDS - 1)), newPoint];

            // ── Threat score derived from attack ratio in recent history ───────
            // Looks at last 10 points so gauge tracks chart visually
            const recent   = hist.slice(-10);
            const totNorm  = recent.reduce((s, p) => s + p.normal, 0);
            const totAtk   = recent.reduce((s, p) => s + p.attack, 0);
            const ratio    = totAtk / Math.max(1, totNorm + totAtk); // 0→1
            // Map ratio to threat score: 0% attacks → ~5, 100% attacks → ~95
            const rawScore = ratio * 90 + 5 + randBetween(-2, 2);
            const newThreatScore = parseFloat(Math.max(3, Math.min(95, rawScore)).toFixed(1));

            // ── Active threats: walk based on attack count ────────────────────
            const newActiveThreats = Math.max(0, Math.min(30,
                Math.round(newAtk * randBetween(0.8, 1.4))
            ));

            // ── Blocked & quarantined: only go up ─────────────────────────────
            const newBlockedInc  = newAtk > 0 ? randInt(0, Math.max(1, Math.ceil(newAtk / 4))) : 0;
            const newBlocked     = (prev.stats.blocked || 0) + newBlockedInc;
            const quarantinedInc = Math.random() < 0.06 ? 1 : 0;
            const newQuarantined = (prev.stats.quarantined_ips || 0) + quarantinedInc;

            // ── Total TX always increments ─────────────────────────────────────
            const txInc    = Math.round(newTps * randBetween(4, 9));
            const newTotalTx = (prev.stats.total_tx || 0) + txInc;

            // ── Stats (skip if WS live) ───────────────────────────────────────
            const nextStats = live ? prev.stats : {
                tps:             parseFloat(newTps.toFixed(1)),
                active_threats:  newActiveThreats,
                blocked:         newBlocked,
                total_tx:        newTotalTx,
                threat_score:    newThreatScore,
                quarantined_ips: newQuarantined,
            };

            // ── Sync threat queue to match active_threats count ───────────────
            // Add threats when count rises, remove from tail when count falls.
            let queue = prev.threatQueue;
            let audit = prev.auditLogs;
            const queuePending = queue.filter(t => !t.analyst_decision);
            const target = live ? (prev.stats.active_threats || 0) : newActiveThreats;
            if (queuePending.length < target) {
                // Need more threats
                const toAdd = Array.from({ length: target - queuePending.length }, () => {
                    const nt = generateSimThreat();
                    return nt;
                });
                queue = [...toAdd, ...queue].slice(0, 100);
                audit = [...toAdd, ...audit].slice(0, 500);
            } else if (queuePending.length > target + 3) {
                // Too many — quietly expire one from the end
                queue = queue.slice(0, queue.length - 1);
            }

            return {
                stats:         nextStats,
                trafficHistory: hist,
                threatQueue:   queue,
                auditLogs:     audit,
                peakTps:       Math.max(prev.peakTps, live ? prev.stats.tps : newTps),
                totalTxToday:  Math.max(prev.totalTxToday, live ? prev.stats.total_tx : newTotalTx),
            };
        });
    },

    // ── Poll (every 10 s): full REST refresh of stats + threats + graph ────────
    pollFromREST: async () => {
        try {
            const [statsData, threatsData, graphData] = await Promise.allSettled([
                fetchJSON('/api/stats'),
                fetchJSON('/api/threats'),
                fetchJSON('/api/graph'),
            ]);

            set(prev => {
                const next = {};

                // Stats
                if (statsData.status === 'fulfilled') {
                    const s = statsData.value;
                    next.stats = s;
                    next.peakTps = Math.max(prev.peakTps, s.tps || 0);
                    next.totalTxToday = Math.max(prev.totalTxToday, s.total_tx || 0);
                }

                // Threats → queue + audit + traffic history
                if (threatsData.status === 'fulfilled') {
                    const threats = threatsData.value.threats || [];
                    if (threats.length) {
                        next.threatQueue = threats
                            .filter(t => !t.analyst_decision && (t.score || 0) >= 40)
                            .slice(0, 100);
                        next.auditLogs = threats.slice(0, 500);
                        next.trafficHistory = buildHistoryFromThreats(threats);
                    }
                }

                // Graph
                if (graphData.status === 'fulfilled') {
                    const { nodes = [], edges = [] } = graphData.value;
                    if (nodes.length) {
                        next.graphNodes = nodes;
                        next.graphEdges = edges;
                    }
                }

                return next;
            });
        } catch (e) {
            console.warn('[Store] pollFromREST error:', e);
        }
    },

    // ── WebSocket message handler ──────────────────────────────────────────────
    handleWsMessage: (msg) => {
        switch (msg.type) {

            case '__ws_open__':
                set({ wsConnected: true });
                // Immediate bootstrap on connect
                get().pollFromREST();
                break;

            case '__ws_close__':
                set({ wsConnected: false });
                break;

            case 'stats': {
                const s = msg.data;
                set(prev => ({
                    stats: s,
                    peakTps: Math.max(prev.peakTps, s.tps || 0),
                    totalTxToday: Math.max(prev.totalTxToday, s.total_tx || 0),
                }));
                break;
            }

            case 'threat': {
                const threat = { ...msg.data, received_at: new Date().toISOString() };
                set(prev => ({
                    threatQueue: [threat, ...prev.threatQueue].slice(0, 100),
                    auditLogs: [threat, ...prev.auditLogs].slice(0, 500),
                    trafficHistory: addToTrafficHistory(prev.trafficHistory, true),
                    totalTxToday: prev.totalTxToday + 1,
                }));
                break;
            }

            case 'transaction': {
                const tx = msg.data;
                set(prev => ({
                    auditLogs: [{ ...tx, score: 0, action: 'PASS' }, ...prev.auditLogs].slice(0, 500),
                    trafficHistory: addToTrafficHistory(prev.trafficHistory, false),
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

            default: break;
        }
    },

    setTab: (i) => set({ activeTab: i }),
    setThreatFilter: (f) => set({ threatFilter: f }),
    selectNode: (node) => set({ selectedNode: node }),
    clearSelectedNode: () => set({ selectedNode: null }),

    resolveAlert: async (event_id, decision) => {
        // Immediately update both queue AND audit log in the client
        set(prev => ({
            // Remove from pending queue
            threatQueue: prev.threatQueue.filter(t => t.event_id !== event_id),
            // Stamp analyst_decision on the matching audit log row
            // (if it exists); prepend a new audit entry if not found
            auditLogs: (() => {
                const idx = prev.auditLogs.findIndex(t => t.event_id === event_id);
                if (idx !== -1) {
                    const updated = [...prev.auditLogs];
                    updated[idx] = { ...updated[idx], analyst_decision: decision, decided_at: new Date().toISOString() };
                    return updated;
                }
                // Threat wasn't in audit log yet — add it now
                const threat = prev.threatQueue.find(t => t.event_id === event_id);
                if (threat) {
                    return [{ ...threat, analyst_decision: decision, decided_at: new Date().toISOString() }, ...prev.auditLogs].slice(0, 500);
                }
                return prev.auditLogs;
            })(),
        }));
        // Best-effort persist to backend (no-op if backend offline)
        try {
            await fetch(`${API}/api/threats/${event_id}/decide`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event_id, decision, analyst_id: 'nodal_officer', notes: '' }),
            });
        } catch (e) { console.warn('[Store] Decision persist failed (offline):', e); }
    },
}));