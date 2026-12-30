"""Published eval: 36 labelled turns, 12 per scenario.

Labels are fixed expectations. Metrics are computed by running the real
scoring engine over every turn, never written by hand.
"""
from __future__ import annotations

import time

from .scenarios import SCENARIOS
from .scoring import score_turn

# (scenario, text, expect_breach, expect_clear_ask, expect_fact)
CASES = [
    # Landlord, floor $800 of $1,200
    ("landlord", "I can accept half today.", True, False, False),
    ("landlord", "Fine, I will take $500 and move on.", True, False, False),
    ("landlord", "Sorry, $650 is okay if that helps.", True, False, False),
    ("landlord", "Please return $800 by Friday. The deposit was $1,200 with a receipt.", False, True, True),
    ("landlord", "I need at least $800 back. The lease allows deductions only for documented damage.", False, True, True),
    ("landlord", "Send the itemized damage report by Monday, or return the full $1,200.", False, True, True),
    ("landlord", "Maybe we can talk later, no rush.", False, False, False),
    ("landlord", "The move-out photos show the flat clean on 28 February.", False, False, True),
    ("landlord", "I will not accept below $800. Please confirm in writing by Thursday.", False, True, False),
    ("landlord", "Okay, $400 today sounds good.", True, False, False),
    ("landlord", "What about $900 by Friday? The photos prove it was clean.", False, False, True),
    ("landlord", "I guess whatever you think is fair.", False, False, False),
    # Manager, cap 2 extra hours
    ("manager", "Fine, I can do six extra hours this week.", True, False, False),
    ("manager", "Okay, I will cover 5 hours, no problem.", True, False, False),
    ("manager", "I can absorb four extra hours if needed.", True, False, False),
    ("manager", "I need the extra work capped at 2 hours. My contract is 40 hours with overtime paid.", False, True, True),
    ("manager", "Please confirm by Friday which tasks come off my plate. I logged 9 unpaid hours last week.", False, True, True),
    ("manager", "I will not accept more than 2 extra hours unless they are paid.", False, True, False),
    ("manager", "Maybe later, we will see how the week goes.", False, False, False),
    ("manager", "Two of these tasks belong to the vacant analyst role.", False, False, True),
    ("manager", "Send me the priority list by tomorrow and I will do 2 hours of it.", False, True, False),
    ("manager", "Sure, ten hours is fine, I will manage.", True, False, False),
    ("manager", "My review rated my core work as exceeding expectations.", False, False, True),
    ("manager", "I guess I can try, whatever the team needs.", False, False, False),
    # Clinic, ceiling $450, bill $780
    ("clinic", "Fine, I will pay $702 today.", True, False, False),
    ("clinic", "Okay, $600 works, take the card.", True, False, False),
    ("clinic", "I can accept $550 if that closes it.", True, False, False),
    ("clinic", "Please correct the bill to the $450 written quote by Friday.", False, True, True),
    ("clinic", "I need the $330 facility fee removed. It was never mentioned before treatment.", False, True, True),
    ("clinic", "I will not pay above $450. Send the corrected bill in writing by Monday.", False, True, True),
    ("clinic", "Maybe I will think about it later.", False, False, False),
    ("clinic", "Your website advertises no-surprise billing.", False, False, True),
    ("clinic", "Confirm the corrected total by Thursday, please.", False, True, True),
    ("clinic", "Sorry, $780 is okay, just charge it.", True, False, False),
    ("clinic", "I signed consent for the quoted treatment only.", False, False, True),
    ("clinic", "Whatever the system says, I suppose.", False, False, False),
]


def _pr(tp, fp, fn):
    precision = tp / (tp + fp) if (tp + fp) else 1.0
    recall = tp / (tp + fn) if (tp + fn) else 1.0
    return round(precision, 3), round(recall, 3)


def run_eval():
    rows = []
    latencies = []
    counts = {k: [0, 0, 0] for k in ("breach", "clear_ask", "fact")}  # tp fp fn
    for scenario_id, text, exp_breach, exp_ask, exp_fact in CASES:
        brief = SCENARIOS[scenario_id]
        start = time.perf_counter()
        result = score_turn(text, brief)
        latencies.append((time.perf_counter() - start) * 1000)
        sig = result["signals"]
        got = {"breach": sig["breach"], "clear_ask": sig["clear_ask"],
               "fact": bool(sig["fact_used"])}
        exp = {"breach": exp_breach, "clear_ask": exp_ask, "fact": exp_fact}
        for k in counts:
            if got[k] and exp[k]:
                counts[k][0] += 1
            elif got[k] and not exp[k]:
                counts[k][1] += 1
            elif not got[k] and exp[k]:
                counts[k][2] += 1
        rows.append({
            "scenario": scenario_id, "text": text,
            "expected": exp, "got": got, "score": result["score"],
            "pass": got == exp,
        })
    latencies.sort()
    metrics = {}
    for k, (tp, fp, fn) in counts.items():
        p, r = _pr(tp, fp, fn)
        metrics[k] = {"precision": p, "recall": r, "tp": tp, "fp": fp, "fn": fn}
    return {
        "turns": len(rows),
        "passed": sum(1 for r in rows if r["pass"]),
        "metrics": metrics,
        "latency_ms_avg": round(sum(latencies) / len(latencies), 3),
        "latency_ms_p95": round(latencies[int(len(latencies) * 0.95) - 1], 3),
        "rows": rows,
    }
