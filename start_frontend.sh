#!/usr/bin/env bash
# start_frontend.sh — Start the SENTINEL BANKING frontend dev server
#
# Usage: ./start_frontend.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/frontend"

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
    echo "[*] Installing npm dependencies..."
    cd "$FRONTEND_DIR" && npm install
fi

echo ""
echo "╔══════════════════════════════════════════════════════╗"
echo "║   SENTINEL BANKING — Frontend Dev Server            ║"
echo "║   Vite on http://localhost:5173                     ║"
echo "║   Press Ctrl+C to stop                              ║"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

cd "$FRONTEND_DIR"
exec npm run dev
