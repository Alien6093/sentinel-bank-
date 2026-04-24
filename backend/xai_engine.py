"""
xai_engine.py — SENTINEL BANKING Gemini XAI Explainability Engine
Fixes applied:
  1. All imports changed to absolute backend.* paths
  2. asyncio.get_event_loop() → asyncio.get_running_loop() (correct inside async context)
  3. Cache key now includes score bucket so different severity levels aren't collapsed
  4. Fallback template for THROTTLE maps to "THROTTLE" key (was THROTTLE: ... missing label)
  5. Gemini SDK usage is correct new-SDK form: google.genai / client.models.generate_content
  6. The file already used the new SDK correctly — no old google.generativeai references found
"""

import asyncio
from datetime import datetime

from backend.config import GEMINI_API_KEY, GEMINI_MODEL, GEMINI_TIMEOUT

from google import genai                          # new SDK — google-genai package

client = genai.Client(api_key=GEMINI_API_KEY)

# ─── Explanation cache ─────────────────────────────────────────────────────────
# key = f"{event_type}_{action}_{score_bucket}" → {"text": str, "time": datetime}
_explanation_cache: dict = {}

# ─── Prompt template ──────────────────────────────────────────────────────────
PROMPT_TEMPLATE = """
You are a cybersecurity AI assistant embedded in SENTINEL BANKING, a security
system protecting Indian banking infrastructure. Explain this threat in plain
English that a bank Nodal Officer can understand.

THREAT DATA:
- Source IP: {source_ip}
- Attack Type: {event_type}
- ML Anomaly Score: {score}/100
- Triggered Action: {action}
- Key Indicators: {indicators}
- Transaction Context: {context}

Write a 2-3 sentence explanation in this exact format:
THREAT DETECTED: [what the attacker did] because [technical reason in simple terms].
RISK: [what could happen if not blocked].
RECOMMENDED ACTION: [what the nodal officer should do].

Be specific, use Indian banking context (UPI, NEFT, RBI, etc.) where relevant.
Keep it under 80 words total.
"""


# ─── Public async API ─────────────────────────────────────────────────────────
async def explain_threat(
    packet_data: dict,
    score: float,
    action: str,
    indicators: list,
) -> str:
    """
    Calls Gemini 1.5 Flash (new SDK) to produce a plain-English threat explanation.
    Falls back to rule-based templates if Gemini times out or fails.
    Never raises — always returns a non-empty string.
    """
    try:
        # Bucket score to avoid flooding cache with nearly-identical entries
        score_bucket = int(score // 10) * 10
        cache_key = f"{packet_data.get('event_type', 'UNK')}_{action}_{score_bucket}"

        if cache_key in _explanation_cache:
            cached = _explanation_cache[cache_key]
            age = (datetime.now() - cached["time"]).total_seconds()
            if age < 300:  # 5-minute TTL
                return cached["text"].replace("{{source_ip}}", packet_data.get("source_ip", "Unknown"))

        prompt = PROMPT_TEMPLATE.format(
            source_ip=packet_data.get("source_ip", "Unknown"),
            event_type=packet_data.get("event_type", "Unknown"),
            score=round(score, 1),
            action=action,
            indicators=", ".join(indicators) if indicators else "None captured",
            context=str(packet_data.get("payload", {}))[:200],
        )

        # Run blocking Gemini call in thread pool — never block the async event loop
        loop = asyncio.get_running_loop()

        def _call_gemini() -> str:
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
            )
            return response.text.strip()

        text = await asyncio.wait_for(
            loop.run_in_executor(None, _call_gemini),
            timeout=GEMINI_TIMEOUT,
        )

        if not text:
            raise ValueError("Empty response from Gemini")

        _explanation_cache[cache_key] = {"text": text, "time": datetime.now()}
        return text

    except asyncio.TimeoutError:
        print(f"[XAI] Gemini timeout after {GEMINI_TIMEOUT}s — using fallback")
        return _fallback_explanation(packet_data, score, action)

    except Exception as e:
        print(f"[XAI] Gemini error: {e} — using fallback")
        return _fallback_explanation(packet_data, score, action)


# ─── Fallback template engine ─────────────────────────────────────────────────
def _fallback_explanation(packet_data: dict, score: float, action: str) -> str:
    """
    Rule-based plain-English explanations used when Gemini is unavailable.
    Every action tier has a complete, non-truncated template.
    """
    source_ip = packet_data.get("source_ip", "Unknown IP")
    event_type = packet_data.get("event_type", "Unknown")

    templates = {
        "QUARANTINE_IP": (
            f"THREAT DETECTED: {source_ip} triggered a honey-token or scored critically high ({score:.0f}/100), "
            f"indicating an advanced intrusion attempt against banking infrastructure. "
            f"RISK: Continued access could lead to data exfiltration, account takeover, or lateral movement across UPI nodes. "
            f"RECOMMENDED ACTION: IP is auto-quarantined. Review full session log and escalate to RBI CIRT if pattern persists."
        ),
        "KILL_TCP_RST": (
            f"THREAT DETECTED: {source_ip} sent a high-severity {event_type} payload (score {score:.0f}/100) "
            f"consistent with an active exploit or malicious data exfiltration attempt. "
            f"RISK: If allowed, attacker could extract NEFT/RTGS transaction records or inject fraudulent entries. "
            f"RECOMMENDED ACTION: Connection forcefully terminated. Mark confirmed and notify the SOC team immediately."
        ),
        "THROTTLE": (
            f"THREAT DETECTED: {source_ip} is generating abnormally high {event_type} request volume (score {score:.0f}/100), "
            f"consistent with a slow-rate DDoS or API scraping attack against banking endpoints. "
            f"RISK: Sustained load could degrade UPI payment processing SLAs and trigger RBI downtime penalties. "
            f"RECOMMENDED ACTION: Source is rate-limited. Monitor for escalation to full EDoS pattern."
        ),
        "WARN": (
            f"THREAT DETECTED: Suspicious {event_type} activity detected from {source_ip} (score {score:.0f}/100). "
            f"Behaviour deviates from normal Indian banking traffic baseline — possible reconnaissance or probe attempt. "
            f"RISK: May be an early-stage attack. Ignoring could allow attacker to map the API surface. "
            f"RECOMMENDED ACTION: Flag for L1 Analyst review. No block applied yet — watch for repeat activity."
        ),
    }

    default = (
        f"THREAT DETECTED: Anomalous {event_type} activity from {source_ip} scored {score:.0f}/100 by ML engine. "
        f"RISK: Potential threat to banking transaction integrity or data confidentiality. "
        f"RECOMMENDED ACTION: Review event details and apply block if pattern is confirmed malicious."
    )

    return templates.get(action, default)