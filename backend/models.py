"""
models.py — SENTINEL BANKING Pydantic Data Models
Fixes applied:
  1. Added LoginRequest model here (auth.py also defines it, but server.py
     used to import it from models — both locations now have it so either import works)
  2. ThreatEvent.gemini_explanation made Optional[str] with default "" — upstream
     code sometimes broadcasts before explanation arrives
  3. AnalystDecision validated: decision must be "CONFIRMED" or "FALSE_POSITIVE"
"""

from pydantic import BaseModel, field_validator
from typing import Optional, List
from datetime import datetime


class TelemetryPacket(BaseModel):
    source_ip: str
    event_type: str           # "UPI", "NEFT", "RTGS", "CARD", "LOGIN", "API"
    payload: dict
    timestamp: str
    amount_paise: Optional[int] = 0
    vpa: Optional[str] = None
    endpoint: Optional[str] = None
    user_agent: Optional[str] = None


class ThreatEvent(BaseModel):
    event_id: int
    source_ip: str
    event_type: str
    score: float
    action: str
    gemini_explanation: Optional[str] = ""
    timestamp: str
    event_hash: Optional[str] = ""
    payload_summary: Optional[str] = ""


class AnalystDecision(BaseModel):
    event_id: int
    decision: str             # "CONFIRMED" or "FALSE_POSITIVE"
    analyst_id: str
    notes: Optional[str] = ""

    @field_validator("decision")
    @classmethod
    def validate_decision(cls, v: str) -> str:
        if v not in ("CONFIRMED", "FALSE_POSITIVE"):
            raise ValueError("decision must be CONFIRMED or FALSE_POSITIVE")
        return v


class LoginRequest(BaseModel):
    username: str
    password: str


class DashboardStats(BaseModel):
    tps: float
    active_threats: int
    blocked: int
    total_tx: int
    threat_score: float
    quarantined_ips: int


class GraphNode(BaseModel):
    id: str
    label: str
    threat_level: str         # "safe", "warn", "critical", "quarantine"
    transaction_count: int
    amount_total_paise: int = 0


class GraphEdge(BaseModel):
    from_node: str
    to_node: str
    amount_paise: int
    event_type: str
    is_threat: bool