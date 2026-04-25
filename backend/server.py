"""
server.py — SENTINEL BANKING FastAPI Backend
Fixes applied:
  1. Removed bare `except ImportError: pass` — all modules now hard-imported
  2. Stats broadcast task runs every 2 seconds on an asyncio.create_task loop
  3. Graph update broadcast runs inside queue processor after every event
  4. db.log_event / db.log_threat are called correctly (synchronous, writer-thread backed)
  5. xai_engine.explain_threat properly awaited (it is async)
  6. GET /api/stats returns full DashboardStats payload matching WS contract
  7. GET /api/threats endpoint added
  8. POST /api/threats/{id}/decide endpoint added (broadcasts decision WS message)
  9. GET /api/graph endpoint added
  10. POST /api/auth/login validates credentials via auth module
  11. WebSocket handler wrapped in Exception catch so malformed frames never crash it
  12. asyncio.get_event_loop() replaced with asyncio.get_running_loop() (correct inside async)
  13. CORS explicitly allows ws origin
"""

import asyncio
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from backend.config import SERVER_HOST, SERVER_PORT, QUEUE_MAX_SIZE, THRESHOLD_WARN
from backend.models import TelemetryPacket, AnalystDecision
from backend.scoring_arbiter import SentinelArbiter
import backend.db as db
import backend.xai_engine as xai_engine
from backend.auth import authenticate_user, create_access_token, LoginRequest

# ─── Global State ─────────────────────────────────────────────────────────────
arbiter = SentinelArbiter()
telemetry_queue: asyncio.Queue = None          # created inside lifespan
_total_tx = 0
_blocked = 0
_quarantined_ips: set = set()
# Track (timestamp, score) for rolling active-threat window
_threat_events: list = []  # list of (unix_time, score)


# ─── WebSocket Hub ─────────────────────────────────────────────────────────────
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active_connections.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self.active_connections:
            self.active_connections.remove(ws)

    async def broadcast(self, message: dict):
        dead: List[WebSocket] = []
        for conn in self.active_connections:
            try:
                await conn.send_json(message)
            except Exception:
                dead.append(conn)
        for d in dead:
            self.disconnect(d)


ws_manager = ConnectionManager()


# ─── Background: Queue Processor ───────────────────────────────────────────────
async def _process_queue():
    """Drain telemetry queue → ML score → DB write → WS broadcast."""
    global _total_tx, _blocked, _quarantined_ips, _threat_events

    while True:
        try:
            packet: TelemetryPacket = await telemetry_queue.get()
            _total_tx += 1

            loop = asyncio.get_running_loop()
            result = await loop.run_in_executor(None, arbiter.evaluate_threat, packet)

            score: float = result["score"]
            action: str = result["action"]
            rule_triggers: list = result.get("rule_triggers", [])

            # Persist to DB (sync, goes through writer-daemon thread)
            event_id = db.log_event(packet, result)

            # Gather graph update data from arbiter
            graph_payload = _build_graph_payload(packet, result)

            if score >= THRESHOLD_WARN:
                # Record this threat for rolling-window active count
                _threat_events.append((time.time(), score))
                if action in ("KILL_TCP_RST", "QUARANTINE_IP"):
                    _blocked += 1
                if action == "QUARANTINE_IP":
                    _quarantined_ips.add(packet.source_ip)

                # Only call Gemini for high-severity threats (KILL/QUARANTINE)
                # This saves ~90% of API quota — WARN/THROTTLE get a local explanation
                if action in ("KILL_TCP_RST", "QUARANTINE_IP"):
                    explanation = await xai_engine.explain_threat(
                        packet.model_dump(), score, action, rule_triggers
                    )
                    db.set_explanation(event_id, explanation)
                else:
                    triggers_str = ', '.join(rule_triggers) if rule_triggers else 'Behavioral anomaly detected by IsolationForest ML'
                    explanation = f"Score {score:.0f} [{action}] — {triggers_str}"

                threat_payload = {
                    "event_id": event_id,
                    "source_ip": packet.source_ip,
                    "event_type": packet.event_type,
                    "score": score,
                    "action": action,
                    "gemini_explanation": explanation,
                    "timestamp": packet.timestamp,
                    "event_hash": db.get_event_hash(event_id),
                }
                await ws_manager.broadcast({"type": "threat", "data": threat_payload})
            else:
                tx_payload = {
                    "event_id": event_id,
                    "source_ip": packet.source_ip,
                    "event_type": packet.event_type,
                    "amount_paise": packet.amount_paise,
                    "timestamp": packet.timestamp,
                }
                await ws_manager.broadcast({"type": "transaction", "data": tx_payload})

            # Always send graph update
            await ws_manager.broadcast({"type": "graph_update", "data": graph_payload})

            telemetry_queue.task_done()

        except Exception as e:
            print(f"[Queue Error] {e}")
            await asyncio.sleep(0.1)


# ─── Background: Stats Broadcaster (every 2 seconds) ──────────────────────────
async def _broadcast_stats():
    """Push live stats to all connected WS clients every 2 seconds."""
    global _total_tx, _blocked, _quarantined_ips, _threat_events
    while True:
        await asyncio.sleep(2)
        try:
            # Compute TPS: count events in ip_history across last 60 s window
            now_t = time.time()
            tps = round(sum(len(v) for v in arbiter.ip_history.values()) / 60.0, 2)

            # Active threats = events with score >= THRESHOLD_WARN in last 60 s
            _threat_events = [e for e in _threat_events if now_t - e[0] <= 60]
            active_threats = len(_threat_events)

            # Threat score = highest score seen in last 60 s (or 0)
            threat_score = round(max((e[1] for e in _threat_events), default=0.0), 1)

            stats_payload = {
                "tps": tps,
                "active_threats": active_threats,
                "blocked": _blocked,
                "total_tx": _total_tx,
                "threat_score": min(100.0, threat_score),
                "quarantined_ips": len(_quarantined_ips),
            }
            await ws_manager.broadcast({"type": "stats", "data": stats_payload})
        except Exception as e:
            print(f"[Stats Broadcast Error] {e}")


# ─── Graph payload builder ─────────────────────────────────────────────────────
def _build_graph_payload(packet: TelemetryPacket, result: dict) -> dict:
    score = result["score"]
    if score >= 95:
        threat_level = "quarantine"
    elif score >= 65:
        threat_level = "critical"
    elif score >= 40:
        threat_level = "warn"
    else:
        threat_level = "safe"

    node = {
        "id": packet.source_ip,
        "label": packet.source_ip,
        "threat_level": threat_level,
        "transaction_count": len(arbiter.ip_history.get(packet.source_ip, [])),
    }
    edge = {
        "from_node": packet.source_ip,
        "to_node": "BANK_CORE",
        "amount_paise": packet.amount_paise or 0,
        "event_type": packet.event_type,
        "is_threat": score >= THRESHOLD_WARN,
    }
    bank_core = {
        "id": "BANK_CORE",
        "label": "BANK_CORE",
        "threat_level": "safe",
        "transaction_count": _total_tx,
    }
    return {"nodes": [bank_core, node], "edges": [edge]}


# ─── App Lifecycle ─────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    global telemetry_queue
    telemetry_queue = asyncio.Queue(maxsize=QUEUE_MAX_SIZE)
    db.init_db()
    print("[*] Starting Background Queue Processor...")
    queue_task = asyncio.create_task(_process_queue())
    print("[*] Starting Stats Broadcaster (2s interval)...")
    stats_task = asyncio.create_task(_broadcast_stats())
    yield
    queue_task.cancel()
    stats_task.cancel()


# ─── App & Middleware ──────────────────────────────────────────────────────────
app = FastAPI(title="SENTINEL BANKING API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── REST Endpoints ────────────────────────────────────────────────────────────
@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "queue_depth": telemetry_queue.qsize() if telemetry_queue else 0,
        "connected_clients": len(ws_manager.active_connections),
        "total_tx": _total_tx,
    }


@app.post("/api/telemetry/ingest")
async def ingest_telemetry(packet: TelemetryPacket):
    if telemetry_queue.full():
        try:
            telemetry_queue.get_nowait()
        except asyncio.QueueEmpty:
            pass
    await telemetry_queue.put(packet)
    return {"status": "queued", "action": "pending"}


@app.get("/api/stats")
async def get_stats():
    now_t = time.time()
    tps = round(sum(len(v) for v in arbiter.ip_history.values()) / 60.0, 2)
    active_threats = len([e for e in _threat_events if now_t - e[0] <= 60])
    threat_score = round(max((e[1] for e in _threat_events if now_t - e[0] <= 60), default=0.0), 1)
    return {
        "tps": tps,
        "active_threats": active_threats,
        "blocked": _blocked,
        "total_tx": _total_tx,
        "threat_score": min(100.0, threat_score),
        "quarantined_ips": len(_quarantined_ips),
    }


@app.get("/api/threats")
async def get_threats():
    loop = asyncio.get_running_loop()
    threats = await loop.run_in_executor(None, db.get_recent_threats, 50)
    return {"threats": threats}


@app.post("/api/threats/{event_id}/decide")
async def decide_threat(event_id: int, decision: AnalystDecision):
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(
        None, db.record_analyst_decision, event_id, decision.decision, decision.analyst_id, decision.notes
    )
    broadcast_payload = {
        "event_id": event_id,
        "decision": decision.decision,
        "analyst_id": decision.analyst_id,
    }
    await ws_manager.broadcast({"type": "decision", "data": broadcast_payload})
    return {"status": "recorded", "event_id": event_id}


@app.get("/api/graph")
async def get_graph():
    loop = asyncio.get_running_loop()
    data = await loop.run_in_executor(None, db.get_graph_snapshot)
    return data


@app.post("/api/auth/login")
async def login(req: LoginRequest):
    user = authenticate_user(req.username, req.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token({"sub": req.username, "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "role": user["role"]}


# ─── WebSocket Endpoint ────────────────────────────────────────────────────────
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep-alive: accept any text but never crash on malformed data
            try:
                await websocket.receive_text()
            except Exception:
                break
    except WebSocketDisconnect:
        pass
    finally:
        ws_manager.disconnect(websocket)


# ─── Entry Point ───────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "backend.server:app",
        host=SERVER_HOST,
        port=SERVER_PORT,
        reload=False,
        log_level="info",
    )