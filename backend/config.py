"""
config.py — SENTINEL BANKING Configuration
Fixes applied:
  1. Added GEMINI_TIMEOUT export (was defined here, now explicitly exported)
  2. All constants grouped and documented
  3. No functional logic here — pure config, safe to import from any module
"""

import os
from dotenv import load_dotenv

load_dotenv()

# ─── Server ────────────────────────────────────────────────────────────────────
SERVER_HOST = os.getenv("SERVER_HOST", "0.0.0.0")
SERVER_PORT = int(os.getenv("SERVER_PORT", "8000"))

# ─── Security ──────────────────────────────────────────────────────────────────
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "CHANGE_ME_IN_PRODUCTION")
JWT_ALGORITHM  = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "8"))

# ─── Database ──────────────────────────────────────────────────────────────────
DB_PATH = os.getenv("DB_PATH", "sentinel.db")

# ─── ML ────────────────────────────────────────────────────────────────────────
ML_CONTAMINATION = float(os.getenv("ML_CONTAMINATION", "0.08"))
QUEUE_MAX_SIZE   = int(os.getenv("QUEUE_MAX_SIZE", "5000"))

# ─── Gemini ────────────────────────────────────────────────────────────────────
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL   = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")
GEMINI_TIMEOUT = 8  # seconds — slightly relaxed from 5s to handle cold-start latency

# ─── Threat thresholds (inclusive lower bound) ─────────────────────────────────
THRESHOLD_WARN       = 40
THRESHOLD_THROTTLE   = 65
THRESHOLD_KILL       = 85
THRESHOLD_QUARANTINE = 95

# ─── Action labels ─────────────────────────────────────────────────────────────
ACTION_PASS       = "PASS"
ACTION_WARN       = "WARN"
ACTION_THROTTLE   = "THROTTLE"
ACTION_KILL       = "KILL_TCP_RST"
ACTION_QUARANTINE = "QUARANTINE_IP"

# ─── Honey-token paths (any access triggers instant QUARANTINE) ────────────────
HONEY_TOKEN_PATHS = [
    "/api/v1/admin/master_keys",
    "/api/v1/internal/db_dump",
    "/api/v1/debug/env",
    "/.git/config",
    "/etc/passwd",
    "/wp-admin",
    "/phpmyadmin",
]

# ─── Indian banking reference data ─────────────────────────────────────────────
BANK_NAMES = [
    "SBI", "HDFC", "ICICI", "Axis", "Kotak", "PNB",
    "Bank of Baroda", "Canara Bank", "Union Bank", "IDFC First",
]

IFSC_PREFIXES = [
    "SBIN", "HDFC", "ICIC", "UTIB", "KKBK",
    "PUNB", "BARB", "CNRB", "UBIN", "IDFB",
]