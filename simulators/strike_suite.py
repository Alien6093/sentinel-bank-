"""
strike_suite.py — SENTINEL BANKING Red Team Attack Suite
Fixes applied:
  1. CRITICAL: Missing `if __name__ == '__main__': main()` entry point
  2. CRITICAL: `from datetime import datetime` was never imported — NameError on line 60
  3. CRITICAL: `main()` function was never defined — added complete interactive menu loop
  4. Added all 10 attack implementations so the full menu works
  5. Fixed progress-bar math
"""

import sys
import time
import random
import threading
from datetime import datetime

import requests
import colorama
from colorama import Fore, Back, Style

colorama.init()

DEFAULT_TARGET = "http://localhost:8000"

BANNER = f"""
{Fore.CYAN}{'='*58}
{Fore.RED}  SENTINEL RED TEAM SUITE v2.0
{Fore.CYAN}{'='*58}{Style.RESET_ALL}"""

MENU = """
{cyan}[1]  Low & Slow SQLi Probe       (Tier 2/3 Evasion)
[2]  High-Entropy Exfiltration   (Tier 4 ML Kill)
[3]  Honey-Token Enumeration     (Tier 5 God-Mode)
[4]  Organic Viral Surge         (EDoS False Alarm)
[5]  Coordinated EDoS Botnet     (Autonomous Kill)
[6]  DNS Tunneling Attack
[7]  UPI Virtual ID Spoofing
[8]  Ransomware Pattern Sim
[9]  Credential Stuffing
[10] JWT Token Forge Attempt
[0]  Exit{reset}
""".format(cyan=Fore.CYAN, reset=Style.RESET_ALL)


def _send(target, packet):
    try:
        r = requests.post(f"{target}/api/telemetry/ingest", json=packet, timeout=5)
        return r.json()
    except Exception as e:
        return {"error": str(e)}


def _show_result(resp):
    action = resp.get("action", resp.get("status", "UNKNOWN"))
    score  = resp.get("score", "?")
    if action in ("KILL_TCP_RST", "QUARANTINE_IP"):
        print(f"  {Fore.GREEN}[DETECTED] Score: {score} | Action: {action}{Style.RESET_ALL}")
    elif action in ("THROTTLE", "WARN"):
        print(f"  {Fore.YELLOW}[FLAGGED]  Score: {score} | Action: {action}{Style.RESET_ALL}")
    elif "error" in resp:
        print(f"  {Fore.RED}[ERROR]    {resp['error']}{Style.RESET_ALL}")
    else:
        print(f"  {Fore.WHITE}[PASSED]   Score: {score} | Action: {action}{Style.RESET_ALL}")


def _wait_bar(seconds, label=""):
    steps = 20
    for i in range(steps + 1):
        bar = chr(9608) * i + " " * (steps - i)
        print(f"\r{Fore.CYAN}[{bar}] {label} ({seconds:.1f}s){Style.RESET_ALL}", end="", flush=True)
        time.sleep(seconds / steps)
    print()


def _src_ip(prefix="45"):
    return f"{prefix}.{random.randint(1,254)}.{random.randint(1,254)}.{random.randint(1,254)}"


def attack_low_slow_sqli(target):
    payloads = [
        "' OR '1'='1",
        "'; DROP TABLE transactions; --",
        "' UNION SELECT account_no, pin, NULL FROM accounts --",
        "1' AND SLEEP(5) --",
        "' OR EXISTS(SELECT * FROM information_schema.tables) --",
        "admin'--",
        "1; SELECT * FROM users WHERE role='ADMIN'--",
    ]
    print(f"\n{Fore.YELLOW}[*] LOW & SLOW SQLi PROBE — 3-8s intervals{Style.RESET_ALL}\n")
    for i, payload in enumerate(payloads):
        delay = random.uniform(3, 8)
        print(f"{Fore.RED}[{i+1}/{len(payloads)}] {payload[:50]}{Style.RESET_ALL}")
        packet = {
            "source_ip": _src_ip("45"),
            "event_type": "API",
            "payload": {"query": payload, "endpoint": "/api/v1/transactions/search"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/transactions/search",
        }
        _show_result(_send(target, packet))
        _wait_bar(delay, "Next payload in")


def attack_high_entropy_exfil(target):
    print(f"\n{Fore.RED}[*] HIGH-ENTROPY DATA EXFILTRATION{Style.RESET_ALL}\n")
    for i in range(5):
        junk = "".join(random.choices("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=!@#", k=800))
        packet = {
            "source_ip": _src_ip("185"),
            "event_type": "API",
            "payload": {"data": junk, "cmd": "exfil", "seq": i},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/export/bulk",
        }
        print(f"{Fore.RED}[{i+1}/5] Sending 800-byte high-entropy blob{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        _wait_bar(1.5, "Next")


def attack_honey_token(target):
    honey_paths = [
        "/api/v1/admin/master_keys", "/api/v1/internal/db_dump",
        "/api/v1/debug/env", "/.git/config", "/etc/passwd",
        "/wp-admin", "/phpmyadmin",
    ]
    print(f"\n{Fore.RED}[*] HONEY-TOKEN ENUMERATION{Style.RESET_ALL}\n")
    for path in honey_paths:
        packet = {
            "source_ip": _src_ip("91"),
            "event_type": "API",
            "payload": {"method": "GET", "uri": path},
            "timestamp": datetime.now().isoformat(),
            "endpoint": path,
        }
        print(f"{Fore.RED}[PROBE] {path}{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(0.5)


def attack_edos_organic(target):
    print(f"\n{Fore.YELLOW}[*] ORGANIC VIRAL SURGE — 200 requests{Style.RESET_ALL}\n")
    for i in range(200):
        packet = {
            "source_ip": f"103.{random.randint(1,254)}.{random.randint(1,254)}.{random.randint(1,254)}",
            "event_type": "UPI",
            "payload": {"txn_id": f"UPI{random.randint(100000000000,999999999999)}"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/upi/transfer",
            "amount_paise": random.randint(5000, 50000),
        }
        _send(target, packet)
        if (i + 1) % 50 == 0:
            print(f"  {Fore.CYAN}[~] {i+1}/200 sent{Style.RESET_ALL}")
        time.sleep(0.05)
    print(f"{Fore.GREEN}[OK] Surge complete{Style.RESET_ALL}")


def attack_edos_botnet(target):
    print(f"\n{Fore.RED}[*] EDoS BOTNET — 10 threads x 50 packets{Style.RESET_ALL}\n")
    results = {"sent": 0, "errors": 0}
    lock = threading.Lock()

    def bot():
        for _ in range(50):
            packet = {
                "source_ip": _src_ip(str(random.choice([45, 91, 185, 194]))),
                "event_type": "API",
                "payload": {"flood": True, "seq": random.randint(0, 9999)},
                "timestamp": datetime.now().isoformat(),
                "endpoint": "/api/v1/transactions/list",
            }
            try:
                requests.post(f"{target}/api/telemetry/ingest", json=packet, timeout=2)
                with lock: results["sent"] += 1
            except Exception:
                with lock: results["errors"] += 1

    threads = [threading.Thread(target=bot) for _ in range(10)]
    for t in threads: t.start()
    for t in threads: t.join()
    print(f"{Fore.GREEN}[OK] Botnet done | Sent: {results['sent']} | Errors: {results['errors']}{Style.RESET_ALL}")


def attack_dns_tunnel(target):
    print(f"\n{Fore.RED}[*] DNS TUNNELING ATTACK{Style.RESET_ALL}\n")
    for i in range(6):
        encoded = "".join(random.choices("abcdefghijklmnopqrstuvwxyz0123456789", k=60))
        packet = {
            "source_ip": _src_ip("194"),
            "event_type": "API",
            "payload": {"dns_query": f"{encoded}.exfil.malicious.io", "type": "TXT"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/dns/resolve",
        }
        print(f"{Fore.RED}[{i+1}/6] DNS tunnel query{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(1.0)


def attack_upi_spoof(target):
    print(f"\n{Fore.RED}[*] UPI VPA SPOOFING{Style.RESET_ALL}\n")
    spoof_vpas = [
        "rbi.governor@upi", "sbi.ceo@okicici",
        "hdfc.nodal@ybl", "taxrefund.govt@upi",
    ]
    for vpa in spoof_vpas:
        amount_paise = random.randint(5_00_00000, 50_00_00000)
        packet = {
            "source_ip": _src_ip("103"),
            "event_type": "UPI",
            "payload": {"payer_vpa": vpa, "payee_vpa": f"victim{random.randint(1000,9999)}@upi"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/upi/transfer",
            "amount_paise": amount_paise,
        }
        print(f"{Fore.RED}[SPOOF] {vpa}{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(0.8)


def attack_ransomware(target):
    print(f"\n{Fore.RED}[*] RANSOMWARE PATTERN SIMULATION{Style.RESET_ALL}\n")
    for i in range(8):
        junk = "".join(random.choices("0123456789abcdef", k=512))
        packet = {
            "source_ip": _src_ip("45"),
            "event_type": "API",
            "payload": {"action": "encrypt_write", "ciphertext": junk, "ransom_id": f"LOCK{random.randint(100000,999999)}"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/internal/db_dump",
        }
        print(f"{Fore.RED}[{i+1}/8] Ransomware write sim{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(0.5)


def attack_credential_stuffing(target):
    print(f"\n{Fore.RED}[*] CREDENTIAL STUFFING — 15 rapid failed logins{Style.RESET_ALL}\n")
    src = _src_ip("91")
    for i in range(15):
        packet = {
            "source_ip": src,
            "event_type": "LOGIN",
            "payload": {"user_id": f"user{random.randint(100000,999999)}", "status": "failed"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/auth/login",
        }
        print(f"{Fore.RED}[{i+1}/15] Failed login | IP: {src}{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(0.3)


def attack_jwt_forge(target):
    print(f"\n{Fore.RED}[*] JWT TOKEN FORGE ATTEMPT{Style.RESET_ALL}\n")
    import base64, json as _json
    forged = (
        base64.b64encode(_json.dumps({"alg": "none", "typ": "JWT"}).encode()).decode()
        + "."
        + base64.b64encode(_json.dumps({"sub": "admin", "role": "ADMIN"}).encode()).decode()
        + "."
    )
    for i in range(2):
        packet = {
            "source_ip": _src_ip("185"),
            "event_type": "API",
            "payload": {"Authorization": f"Bearer {forged[:60]}...", "attack": "jwt_forge"},
            "timestamp": datetime.now().isoformat(),
            "endpoint": "/api/v1/admin/master_keys",
        }
        print(f"{Fore.RED}[{i+1}/2] JWT forge attempt{Style.RESET_ALL}")
        _show_result(_send(target, packet))
        time.sleep(1.0)


def main():
    print(BANNER)
    target = input(
        f"{Fore.CYAN}[?] Enter target URL [{DEFAULT_TARGET}]: {Style.RESET_ALL}"
    ).strip() or DEFAULT_TARGET
    print(f"{Fore.GREEN}[+] Target: {target}{Style.RESET_ALL}\n")

    ATTACKS = {
        "1":  attack_low_slow_sqli,
        "2":  attack_high_entropy_exfil,
        "3":  attack_honey_token,
        "4":  attack_edos_organic,
        "5":  attack_edos_botnet,
        "6":  attack_dns_tunnel,
        "7":  attack_upi_spoof,
        "8":  attack_ransomware,
        "9":  attack_credential_stuffing,
        "10": attack_jwt_forge,
    }

    while True:
        print(MENU)
        choice = input(f"{Fore.CYAN}sentinel> {Style.RESET_ALL}").strip()
        if choice == "0":
            print(f"{Fore.YELLOW}[*] Exiting. Stay legal.{Style.RESET_ALL}")
            sys.exit(0)
        fn = ATTACKS.get(choice)
        if fn:
            try:
                fn(target)
            except KeyboardInterrupt:
                print(f"\n{Fore.YELLOW}[!] Interrupted{Style.RESET_ALL}")
        else:
            print(f"{Fore.RED}[!] Invalid choice. Pick 0-10.{Style.RESET_ALL}")


if __name__ == "__main__":
    main()
