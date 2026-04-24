"""
bank_sim.py — SENTINEL BANKING Infinite Traffic Simulator
Fixes applied:
  1. CRITICAL: Missing `if __name__ == '__main__': run_simulation()` entry point —
     the script was importing fine but silently doing nothing when run directly
  2. CRITICAL: `generate_packet()` function called at line 83 but NEVER defined —
     added all four missing generators: generate_neft_packet, generate_rtgs_packet,
     generate_card_packet, generate_login_packet + the dispatcher generate_packet()
  3. `endpoint` field added to all packets (TelemetryPacket model requires it as Optional
     but the backend scoring_arbiter accesses it — missing caused KeyErrors in rules)
  4. Added graceful KeyboardInterrupt handler so Ctrl-C prints stats then exits cleanly
  5. Correct 100ms sleep (was already there — preserved)
"""

import requests
import random
import time
import math
from datetime import datetime

import colorama
from colorama import Fore, Style

colorama.init()

BASE_URL = "http://localhost:8000"


# ─── Traffic pattern helpers ──────────────────────────────────────────────────

def get_traffic_multiplier() -> float:
    """Returns a volume multiplier based on Indian banking traffic patterns."""
    now = datetime.now()
    hour = now.hour
    day  = now.day

    hour_profile = {
        0: 0.05, 1: 0.03, 2: 0.02, 3: 0.02, 4: 0.03, 5: 0.08,
        6: 0.15, 7: 0.35, 8: 0.65, 9: 0.92, 10: 1.00, 11: 0.95,
        12: 0.80, 13: 0.70, 14: 0.90, 15: 0.95, 16: 0.88, 17: 0.75,
        18: 0.85, 19: 0.80, 20: 0.65, 21: 0.50, 22: 0.30, 23: 0.15,
    }
    multiplier = hour_profile.get(hour, 0.5)

    # Salary-day boost (1st–3rd, 28th–31st)
    if day in (1, 2, 3, 28, 29, 30, 31):
        multiplier *= 2.2

    # ±15 % random noise for realism
    multiplier *= random.uniform(0.85, 1.15)

    return max(0.02, multiplier)


def _indian_ip() -> str:
    prefix = random.choice(["103", "49", "117", "182"])
    return f"{prefix}.{random.randint(1,254)}.{random.randint(1,254)}.{random.randint(1,254)}"


def _vpa() -> str:
    formats = [
        f"user{random.randint(1000,9999)}@upi",
        f"9{random.randint(100000000,999999999)}@paytm",
        f"user{random.randint(100,999)}@okicici",
        f"shop{random.randint(1,999)}@ybl",
        f"name{random.randint(10,99)}@kotak",
    ]
    return random.choice(formats)


# ─── Packet generators ────────────────────────────────────────────────────────

def generate_upi_packet() -> dict:
    """72% of traffic — retail UPI payments."""
    amount_range = random.choices(
        [(5000, 200000), (200000, 5000000), (5000000, 20000000)],
        weights=[70, 25, 5],
    )[0]
    amount_paise = random.randint(*amount_range)
    return {
        "source_ip": _indian_ip(),
        "event_type": "UPI",
        "payload": {
            "txn_id":    f"UPI{random.randint(100000000000, 999999999999)}",
            "payer_vpa": _vpa(),
            "payee_vpa": _vpa(),
            "amount_paise": amount_paise,
            "remarks":   random.choice(["Payment", "Transfer", "Bill", "Rent", "Recharge"]),
        },
        "amount_paise": amount_paise,
        "timestamp":    datetime.now().isoformat(),
        "endpoint":     "/api/v1/upi/transfer",
    }


def generate_neft_packet() -> dict:
    """15% of traffic — NEFT bank transfers."""
    amount_paise = random.randint(1_00000, 10_00_00000)  # ₹1 000 – ₹10 00 000
    ifsc_codes   = ["SBIN0001234", "HDFC0002345", "ICIC0003456", "UTIB0004567", "KKBK0005678"]
    return {
        "source_ip": _indian_ip(),
        "event_type": "NEFT",
        "payload": {
            "txn_id":       f"NEFT{random.randint(10000000, 99999999)}",
            "remitter_acc": f"{random.randint(10000000000, 99999999999)}",
            "beneficiary_acc": f"{random.randint(10000000000, 99999999999)}",
            "ifsc":         random.choice(ifsc_codes),
            "amount_paise": amount_paise,
            "narration":    random.choice(["Salary", "Vendor Payment", "EMI", "Loan Repayment"]),
        },
        "amount_paise": amount_paise,
        "timestamp":    datetime.now().isoformat(),
        "endpoint":     "/api/v1/neft/initiate",
    }


def generate_rtgs_packet() -> dict:
    """8% of traffic — high-value RTGS transactions."""
    amount_paise = random.randint(2_00_00000, 500_00_00000)  # ₹2 L – ₹5 Cr
    return {
        "source_ip": _indian_ip(),
        "event_type": "RTGS",
        "payload": {
            "txn_id":       f"RTGS{random.randint(1000000, 9999999)}",
            "remitter_acc": f"{random.randint(10000000000, 99999999999)}",
            "beneficiary_acc": f"{random.randint(10000000000, 99999999999)}",
            "ifsc":         f"SBIN{random.randint(1000000, 9999999)}",
            "amount_paise": amount_paise,
            "purpose":      random.choice(["Business Payment", "Real Estate", "Corporate Settlement"]),
        },
        "amount_paise": amount_paise,
        "timestamp":    datetime.now().isoformat(),
        "endpoint":     "/api/v1/rtgs/initiate",
    }


def generate_card_packet() -> dict:
    """4% of traffic — debit/credit card transactions."""
    amount_paise = random.randint(10000, 50_00000)  # ₹100 – ₹50 000
    return {
        "source_ip": _indian_ip(),
        "event_type": "CARD",
        "payload": {
            "txn_id":     f"CARD{random.randint(100000000, 999999999)}",
            "card_last4": f"{random.randint(1000, 9999)}",
            "merchant":   random.choice(["Amazon", "Swiggy", "Flipkart", "BigBasket", "Zomato"]),
            "amount_paise": amount_paise,
            "card_type":  random.choice(["VISA", "MASTERCARD", "RUPAY"]),
        },
        "amount_paise": amount_paise,
        "timestamp":    datetime.now().isoformat(),
        "endpoint":     "/api/v1/card/authorize",
    }


def generate_login_packet() -> dict:
    """1% of traffic — net-banking login events."""
    status = random.choices(["success", "failed"], weights=[85, 15])[0]
    return {
        "source_ip": _indian_ip(),
        "event_type": "LOGIN",
        "payload": {
            "user_id":    f"user{random.randint(100000, 999999)}",
            "status":     status,
            "channel":    random.choice(["netbanking", "mobile", "api"]),
            "user_agent": random.choice([
                "Mozilla/5.0 (Android 13; Mobile)",
                "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0)",
                "SBI YONO/2.3.1",
            ]),
        },
        "amount_paise": 0,
        "timestamp":    datetime.now().isoformat(),
        "endpoint":     "/api/v1/auth/login",
    }


def generate_packet(packet_type: str) -> dict:
    """Dispatcher — returns the correct generator based on type."""
    generators = {
        "UPI":   generate_upi_packet,
        "NEFT":  generate_neft_packet,
        "RTGS":  generate_rtgs_packet,
        "CARD":  generate_card_packet,
        "LOGIN": generate_login_packet,
    }
    return generators.get(packet_type, generate_upi_packet)()


# ─── Main simulation loop ─────────────────────────────────────────────────────

def run_simulation(base_tps: int = 50):
    """Infinite loop — sends HTTP telemetry packets to the Sentinel backend."""
    print(f"{Fore.CYAN}{'='*55}")
    print(f"{Fore.CYAN}  SENTINEL BANKING — Indian Traffic Simulator v2.0")
    print(f"{Fore.CYAN}{'='*55}{Style.RESET_ALL}")
    print(f"{Fore.GREEN}[+] Backend target : {BASE_URL}")
    print(f"[+] Base TPS       : {base_tps}")
    print(f"[+] Press Ctrl-C to stop{Style.RESET_ALL}\n")

    tx_count = 0
    err_count = 0

    try:
        while True:
            multiplier  = get_traffic_multiplier()
            actual_tps  = max(1, int(base_tps * multiplier))
            batch_size  = max(1, actual_tps // 10)

            for _ in range(batch_size):
                packet_type = random.choices(
                    ["UPI", "NEFT", "RTGS", "CARD", "LOGIN"],
                    weights=[72, 15, 8, 4, 1],
                )[0]
                packet = generate_packet(packet_type)

                try:
                    resp = requests.post(
                        f"{BASE_URL}/api/telemetry/ingest",
                        json=packet,
                        timeout=2,
                    )
                    if resp.status_code == 200:
                        tx_count += 1
                    else:
                        err_count += 1
                except requests.exceptions.ConnectionError:
                    err_count += 1
                except Exception:
                    err_count += 1

            if tx_count > 0 and tx_count % 100 == 0:
                print(
                    f"{Fore.GREEN}[SIM] Sent: {tx_count:,} | "
                    f"TPS: {actual_tps} | "
                    f"Multiplier: {multiplier:.2f}x | "
                    f"Errors: {err_count}{Style.RESET_ALL}"
                )

            time.sleep(0.1)  # 100 ms batches → smooth flow

    except KeyboardInterrupt:
        print(f"\n{Fore.YELLOW}[SIM] Simulation stopped by user.")
        print(f"[SIM] Total packets sent : {tx_count:,}")
        print(f"[SIM] Total errors       : {err_count:,}{Style.RESET_ALL}")


# ─── Entry point ─────────────────────────────────────────────────────────────

if __name__ == "__main__":
    run_simulation()