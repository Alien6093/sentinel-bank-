"""
scoring_arbiter.py — SENTINEL BANKING IsolationForest ML Engine
Fixes applied:
  1. All imports changed to absolute package paths (backend.config, backend.models)
     so the file works when run from the project root as `python backend/server.py`
  2. packet.payload.get("status") would crash if payload is None — added guard
  3. `endpoint_str` computed from `packet.endpoint or ""` (was calling .lower() on
     potential None via str(None))
  4. Added `rule_triggers` key to all early-return paths so server.py never KeyErrors
"""

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
import math
from datetime import datetime, timedelta
import json

from backend.models import TelemetryPacket
from backend.config import (
    ML_CONTAMINATION, THRESHOLD_WARN, THRESHOLD_THROTTLE,
    THRESHOLD_KILL, THRESHOLD_QUARANTINE, HONEY_TOKEN_PATHS,
    ACTION_PASS, ACTION_WARN, ACTION_THROTTLE, ACTION_KILL, ACTION_QUARANTINE,
)


class SentinelArbiter:
    def __init__(self):
        self.model = IsolationForest(
            contamination=ML_CONTAMINATION,
            n_estimators=200,
            random_state=42,
        )
        self.is_trained = False
        self.exception_whitelist: set = set()

        # In-memory state tracking
        self.ip_history: dict = {}
        self.ip_fail_counts: dict = {}
        self.honey_triggered: set = set()
        self.amount_history: list = []

        self._pretrain()

    # ─── Pre-training ────────────────────────────────────────────────────────
    def _pretrain(self):
        """Warm up with 2 000 synthetic benign samples to prevent cold-start anomalies."""
        print("[ML] Generating synthetic baseline data...")
        synthetic_data = []
        for _ in range(2000):
            synthetic_data.append([
                np.random.uniform(0.1, 2.0),      # request_rate
                np.random.uniform(-0.5, 1.0),     # amount_zscore
                np.random.uniform(1.0, 3.5),      # payload_entropy
                math.sin(2 * math.pi * 14 / 24),  # time_hour_sin (2 PM)
                math.cos(2 * math.pi * 14 / 24),  # time_hour_cos (2 PM)
                0.0,                              # fail_rate
                np.random.uniform(1.0, 3.0),      # endpoint_diversity
                math.log10(np.random.uniform(100, 50000) + 1),  # amount_log
            ])
        df = pd.DataFrame(synthetic_data)
        self.model.fit(df)
        self.is_trained = True
        print("[ML] Isolation Forest baseline pre-training complete.")

    # ─── Feature helpers ─────────────────────────────────────────────────────
    @staticmethod
    def _calculate_entropy(payload_str: str) -> float:
        if not payload_str:
            return 0.0
        entropy = 0.0
        for ch in set(payload_str):
            p = payload_str.count(ch) / len(payload_str)
            if p > 0:
                entropy -= p * math.log(p, 2)
        return entropy

    # ─── Feature extraction ──────────────────────────────────────────────────
    def extract_features(self, packet: TelemetryPacket) -> np.ndarray:
        now = datetime.fromisoformat(packet.timestamp) if packet.timestamp else datetime.now()
        ip = packet.source_ip

        # State management
        if ip not in self.ip_history:
            self.ip_history[ip] = []
        self.ip_history[ip].append({"time": now, "endpoint": packet.endpoint or ""})

        # Rolling 60-second window
        cutoff = now - timedelta(seconds=60)
        self.ip_history[ip] = [r for r in self.ip_history[ip] if r["time"] > cutoff]

        # 1. Request rate (req/sec over last minute)
        request_rate = len(self.ip_history[ip]) / 60.0

        # 2. Amount z-score
        amount = packet.amount_paise or 0
        self.amount_history.append(amount)
        if len(self.amount_history) > 1000:
            self.amount_history.pop(0)
        mean_amt = float(np.mean(self.amount_history)) if self.amount_history else 0.0
        std_amt  = float(np.std(self.amount_history)) if len(self.amount_history) > 1 else 1.0
        amount_zscore = (amount - mean_amt) / (std_amt + 1e-5)

        # 3. Payload entropy
        payload_str = json.dumps(packet.payload) if packet.payload else ""
        payload_entropy = self._calculate_entropy(payload_str)

        # 4 & 5. Circular time encoding
        time_hour_sin = math.sin(2 * math.pi * now.hour / 24)
        time_hour_cos = math.cos(2 * math.pi * now.hour / 24)

        # 6. Fail rate
        fails = self.ip_fail_counts.get(ip, 0)
        fail_rate = fails / max(1, len(self.ip_history[ip]))

        # 7. Endpoint diversity
        endpoints = {r["endpoint"] for r in self.ip_history[ip]}
        endpoint_diversity = float(len(endpoints))

        # 8. Amount (log scale)
        amount_log = math.log10(amount + 1)

        return np.array([[
            request_rate, amount_zscore, payload_entropy,
            time_hour_sin, time_hour_cos, fail_rate,
            endpoint_diversity, amount_log,
        ]])

    # ─── Main evaluation ─────────────────────────────────────────────────────
    def evaluate_threat(self, packet: TelemetryPacket) -> dict:
        features = self.extract_features(packet)
        ip = packet.source_ip

        # Whitelist override — still populates rule_triggers for API consistency
        if ip in self.exception_whitelist:
            return {"score": 0.0, "action": ACTION_PASS, "rule_triggers": [], "raw_features": features[0].tolist()}

        # Base ML score  (decision_function: lower → more anomalous)
        decision_score = self.model.decision_function(features)[0]
        base_score = max(0.0, min(100.0, (-decision_score * 50) + 50))

        final_score = base_score
        rule_triggers: list = []

        payload_str  = str(packet.payload or {}).lower()
        endpoint_str = (packet.endpoint or "").lower()

        # ── Rule boosters ──────────────────────────────────────────────────
        # Honey-token trap
        if ip in self.honey_triggered or any(ht in endpoint_str for ht in HONEY_TOKEN_PATHS):
            self.honey_triggered.add(ip)
            final_score = 100.0
            rule_triggers.append("Honey-token Accessed")

        # Credential stuffing
        if packet.event_type == "LOGIN":
            payload_status = (packet.payload or {}).get("status", "")
            if payload_status == "failed":
                self.ip_fail_counts[ip] = self.ip_fail_counts.get(ip, 0) + 1
                if self.ip_fail_counts[ip] > 10:
                    final_score += 30
                    rule_triggers.append("Credential Stuffing Detected")

        # SQL injection signatures
        sql_keywords = [
            "' or '1'='1", "drop table", "union select",
            "waitfor delay", "sleep(", "information_schema",
        ]
        if any(kw in payload_str for kw in sql_keywords):
            final_score += 45
            rule_triggers.append("SQL Injection Signature")

        # High-entropy exfiltration (large + high-entropy payload)
        if features[0][2] > 7.0 and len(payload_str) > 500:
            final_score += 25
            rule_triggers.append("High Entropy Data Exfiltration")

        # DDoS / volumetric surge (>10 req/sec)
        if features[0][0] > 10.0:
            final_score += 35
            rule_triggers.append("DDoS / Volumetric Surge")

        final_score = max(0.0, min(100.0, final_score))

        # Determine action tier
        if final_score >= THRESHOLD_QUARANTINE:
            action = ACTION_QUARANTINE
        elif final_score >= THRESHOLD_KILL:
            action = ACTION_KILL
        elif final_score >= THRESHOLD_THROTTLE:
            action = ACTION_THROTTLE
        elif final_score >= THRESHOLD_WARN:
            action = ACTION_WARN
        else:
            action = ACTION_PASS

        return {
            "score": round(final_score, 1),
            "action": action,
            "rule_triggers": rule_triggers,
            "raw_features": features[0].tolist(),
        }


# ─── Quick smoke-test ─────────────────────────────────────────────────────────
if __name__ == "__main__":
    print("[*] Testing ML Arbiter Initialization...")
    arbiter = SentinelArbiter()
    test_packet = TelemetryPacket(
        source_ip="192.168.1.1",
        event_type="API",
        payload={"query": "' OR '1'='1"},
        timestamp=datetime.now().isoformat(),
        endpoint="/api/v1/search",
    )
    res = arbiter.evaluate_threat(test_packet)
    print(f"Test Result: score={res['score']} action={res['action']} triggers={res['rule_triggers']}")