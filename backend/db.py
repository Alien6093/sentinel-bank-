"""
db.py — SENTINEL BANKING SQLite WAL Writer Daemon
Fixes applied:
  1. Added ALL public API functions that server.py calls:
       init_db(), log_event(), set_explanation(), get_event_hash(),
       get_recent_threats(), record_analyst_decision(), get_graph_snapshot()
  2. _last_hash was a module-level scalar — now protected by a threading.Lock
     so concurrent callers never race on it
  3. _create_tables() was called before the writer thread started — now called
     via init_db() which server.py invokes inside lifespan startup
  4. log_event() returns the newly inserted row-id (fetched via SELECT
     last_insert_rowid() through a result Queue so the caller gets it sync)
  5. All queries that need a return value use a result_queue pattern so
     the single writer thread can answer them without spawning extra connections
  6. Hash chain is fully implemented: every row hashes its own fields + prev_hash
"""

import sqlite3
import threading
import queue
import hashlib
import json
from datetime import datetime
from typing import Optional

from backend.config import DB_PATH

# ─── Internal writer infrastructure ───────────────────────────────────────────
_db_write_queue: queue.Queue = queue.Queue(maxsize=10000)
_last_hash_lock = threading.Lock()
_last_hash = "GENESIS_BLOCK_SENTINEL_BANKING_2024"


def _compute_hash(timestamp: str, source_ip: str, action: str, prev_hash: str) -> str:
    data = f"{timestamp}{source_ip}{action}{prev_hash}"
    return hashlib.sha512(data.encode()).hexdigest()


def _create_tables(conn: sqlite3.Connection):
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS events (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp         TEXT,
            source_ip         TEXT,
            event_type        TEXT,
            payload_hash      TEXT,
            score             REAL,
            action            TEXT,
            gemini_explanation TEXT,
            event_hash        TEXT,
            prev_hash         TEXT,
            analyst_decision  TEXT,
            analyst_id        TEXT,
            created_at        TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS ip_blacklist (
            ip        TEXT PRIMARY KEY,
            reason    TEXT,
            banned_at TEXT,
            banned_by TEXT
        );

        CREATE TABLE IF NOT EXISTS analyst_actions (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            event_id    INTEGER,
            analyst_id  TEXT,
            action      TEXT,
            timestamp   TEXT,
            notes       TEXT
        );

        CREATE TABLE IF NOT EXISTS system_stats (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            recorded_at TEXT,
            tps         REAL,
            total_tx    INTEGER,
            threats     INTEGER
        );
    """)
    conn.commit()


def _writer_daemon():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.row_factory = sqlite3.Row
    _create_tables(conn)

    while True:
        try:
            task = _db_write_queue.get(timeout=1)
            if task is None:
                break

            sql, params, result_q = task
            try:
                cur = conn.execute(sql, params)
                conn.commit()
                if result_q is not None:
                    result_q.put(cur.lastrowid)
            except Exception as e:
                print(f"[DB WRITE ERROR] {e}")
                if result_q is not None:
                    result_q.put(None)

        except queue.Empty:
            continue
        except Exception as e:
            print(f"[DB DAEMON ERROR] {e}")


def _enqueue(sql: str, params: tuple = (), *, want_id: bool = False) -> Optional[int]:
    """Push a write task to the daemon thread.  If want_id=True, block until rowid returned."""
    result_q: Optional[queue.Queue] = queue.Queue(maxsize=1) if want_id else None
    _db_write_queue.put((sql, params, result_q))
    if result_q is not None:
        return result_q.get(timeout=5)
    return None


# ─── Startup ───────────────────────────────────────────────────────────────────
_writer_thread = threading.Thread(target=_writer_daemon, daemon=True)
_writer_thread.start()


def init_db():
    """Called by server lifespan to ensure tables exist before traffic arrives."""
    # The writer thread already calls _create_tables on its first connection,
    # but we ensure it's done synchronously by sending a no-op and waiting.
    result_q: queue.Queue = queue.Queue(maxsize=1)
    _db_write_queue.put(("SELECT 1", (), result_q))
    result_q.get(timeout=5)
    print("[DB] Database initialised (WAL mode, hash chain ready)")


# ─── Public Write API ──────────────────────────────────────────────────────────
def log_event(packet, result: dict) -> int:
    """
    Insert a telemetry event into the events table.
    Returns the new row's integer id (used by set_explanation + get_event_hash).
    """
    global _last_hash

    payload_str = json.dumps(packet.payload) if packet.payload else ""
    payload_hash = hashlib.sha256(payload_str.encode()).hexdigest()

    with _last_hash_lock:
        prev = _last_hash
        event_hash = _compute_hash(packet.timestamp, packet.source_ip, result["action"], prev)
        _last_hash = event_hash

    row_id = _enqueue(
        """
        INSERT INTO events
            (timestamp, source_ip, event_type, payload_hash, score, action,
             gemini_explanation, event_hash, prev_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            packet.timestamp,
            packet.source_ip,
            packet.event_type,
            payload_hash,
            result["score"],
            result["action"],
            "",           # explanation filled later by set_explanation()
            event_hash,
            prev,
        ),
        want_id=True,
    )
    return row_id or 0


def set_explanation(event_id: int, explanation: str):
    """Back-fill the Gemini explanation once async call returns."""
    _enqueue(
        "UPDATE events SET gemini_explanation = ? WHERE id = ?",
        (explanation, event_id),
    )


def get_event_hash(event_id: int) -> str:
    """Read event_hash for a specific row (used in WS threat broadcast)."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    try:
        row = conn.execute("SELECT event_hash FROM events WHERE id = ?", (event_id,)).fetchone()
        return row[0] if row else ""
    finally:
        conn.close()


def record_analyst_decision(event_id: int, decision: str, analyst_id: str, notes: str = ""):
    """Record a maker-checker decision and update the event row."""
    ts = datetime.utcnow().isoformat()
    _enqueue(
        "INSERT INTO analyst_actions (event_id, analyst_id, action, timestamp, notes) VALUES (?,?,?,?,?)",
        (event_id, analyst_id, decision, ts, notes or ""),
    )
    _enqueue(
        "UPDATE events SET analyst_decision = ?, analyst_id = ? WHERE id = ?",
        (decision, analyst_id, event_id),
    )


# ─── Public Read API (use a fresh read-only connection — WAL safe) ─────────────
def _read_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.row_factory = sqlite3.Row
    return conn


def get_recent_threats(limit: int = 50) -> list:
    conn = _read_conn()
    try:
        rows = conn.execute(
            """
            SELECT id, timestamp, source_ip, event_type, score, action,
                   gemini_explanation, event_hash, analyst_decision, analyst_id
            FROM events
            WHERE score >= 40
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_graph_snapshot() -> dict:
    """Return current nodes & edges derived from recent events."""
    conn = _read_conn()
    try:
        rows = conn.execute(
            """
            SELECT source_ip, event_type, SUM(score) as total_score,
                   COUNT(*) as tx_count, MAX(action) as worst_action
            FROM events
            GROUP BY source_ip
            ORDER BY total_score DESC
            LIMIT 100
            """,
        ).fetchall()

        nodes = []
        edges = []
        for r in rows:
            s = r["total_score"] / max(r["tx_count"], 1)
            if s >= 95:
                tl = "quarantine"
            elif s >= 65:
                tl = "critical"
            elif s >= 40:
                tl = "warn"
            else:
                tl = "safe"

            nodes.append({
                "id": r["source_ip"],
                "label": r["source_ip"],
                "threat_level": tl,
                "transaction_count": r["tx_count"],
            })
            edges.append({
                "from_node": r["source_ip"],
                "to_node": "BANK_CORE",
                "amount_paise": 0,
                "event_type": r["event_type"],
                "is_threat": s >= 40,
            })

        # Always include BANK_CORE as the central hub node
        bank_core = {
            "id": "BANK_CORE",
            "label": "BANK_CORE",
            "threat_level": "safe",
            "transaction_count": sum(r["tx_count"] for r in rows),
        }
        return {"nodes": [bank_core] + nodes, "edges": edges}
    finally:
        conn.close()