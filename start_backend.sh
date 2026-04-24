#!/usr/bin/env bash
# start_backend.sh — Start the SENTINEL BANKING backend server
#
# Usage:
#   ./start_backend.sh              → runs in foreground (Ctrl+C to stop)
#   ./start_backend.sh --daemon     → runs in background, writes PID to .server.pid
#   ./start_backend.sh --stop       → kills the background process
#
# Pre-requisites:
#   cd sentinel-banking && source venv/bin/activate
#   pip install -r requirements.txt

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$SCRIPT_DIR/.server.pid"
LOG_FILE="$SCRIPT_DIR/.server.log"

# ── Handle --stop ──────────────────────────────────────────────────────────────
if [[ "$1" == "--stop" ]]; then
    if [[ -f "$PID_FILE" ]]; then
        PID=$(cat "$PID_FILE")
        echo "[*] Stopping server (PID $PID)..."
        kill "$PID" 2>/dev/null && echo "[OK] Stopped." || echo "[WARN] Process not found."
        rm -f "$PID_FILE"
    else
        echo "[*] No .server.pid found — trying pkill uvicorn..."
        pkill -f "uvicorn.*backend.server" 2>/dev/null || echo "Nothing to stop."
    fi
    exit 0
fi

# ── Activate venv if not already active ───────────────────────────────────────
if [[ -z "$VIRTUAL_ENV" ]]; then
    if [[ -f "$SCRIPT_DIR/venv/bin/activate" ]]; then
        echo "[*] Activating venv..."
        source "$SCRIPT_DIR/venv/bin/activate"
    else
        echo "[ERROR] No venv found at $SCRIPT_DIR/venv"
        echo "        Run: python3 -m venv venv && pip install -r requirements.txt"
        exit 1
    fi
fi

# ── Check requirements ────────────────────────────────────────────────────────
python -c "import fastapi, uvicorn, sklearn, bcrypt, jose" 2>/dev/null || {
    echo "[*] Installing requirements..."
    pip install -r "$SCRIPT_DIR/requirements.txt" --quiet
}

# ── Handle --daemon ────────────────────────────────────────────────────────────
if [[ "$1" == "--daemon" ]]; then
    echo "[*] Starting SENTINEL BANKING backend in daemon mode..."
    cd "$SCRIPT_DIR"
    nohup python -m backend.server > "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
    sleep 2
    if curl -sf http://localhost:8000/api/health > /dev/null 2>&1; then
        echo "[OK] Server is UP on http://localhost:8000 (PID $(cat $PID_FILE))"
        echo "[*]  Logs: $LOG_FILE"
    else
        echo "[ERROR] Server failed to start. Check $LOG_FILE"
        cat "$LOG_FILE"
    fi
    exit 0
fi

# ── Foreground (default) ───────────────────────────────────────────────────────
echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║   SENTINEL BANKING — Backend Server                 ║"
echo "║   FastAPI + Uvicorn on http://localhost:8000        ║"
echo "║   Press Ctrl+C to stop                              ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

cd "$SCRIPT_DIR"
exec python -m backend.server
