"""Counterpart tactic engine.

The counterpart reacts to what the user actually did: a concession gets
pocketed and pressed, delay gets a deadline, a fact gets challenged,
a clear ask gets a partial offer, a held boundary gets guilt or
paperwork, a dated next step gets wriggling, and a full strong turn
(clear ask + fact + boundary + dated next step) earns acceptance.
"""
from __future__ import annotations


def _fmt_offer(brief, offer):
    if offer is None:
        return "that"
    if brief["floor"]["kind"] == "hours_cap":
        return f"{offer} hours"
    return f"${offer:,}"


def _lower_offer(brief, offer):
    if offer is None:
        return "less"
    if brief["floor"]["kind"] == "hours_cap":
        return f"{offer + 2} hours"
    if brief["floor"]["kind"] == "money_ceiling":
        return f"${round(offer * 1.1):,}"
    return f"${max(50, round(offer * 0.8 / 10) * 10):,}"


def _accept_amount(brief, signals):
    floor = brief["floor"]
    offer = signals.get("offer")
    if floor["kind"] == "hours_cap":
        return f"{floor['amount']} extra hours a week, paid or traded"
    if offer and not signals["breach"]:
        return f"${offer:,}"
    return f"${floor['amount']:,}"


def _accept_date(text):
    import re
    m = re.search(r"\b(by|before|on)\s+((?:monday|tuesday|wednesday|thursday|"
                  r"friday|saturday|sunday|tomorrow|today)|"
                  r"(?:january|february|march|april|may|june|july|august|"
                  r"september|october|november|december)\s+\d{1,2}|"
                  r"\d{1,2}\s+(?:january|february|march|april|may|june|july|"
                  r"august|september|october|november|december))", text, re.I)
    if m:
        return m.group(2)
    m = re.search(r"within\s+\d+\s+(?:days?|weeks?)", text, re.I)
    return m.group(0) if m else "Friday"


def choose_tactic(signals, history_tactics, strong_streak):
    """Pick the tactic the counterpart uses next, from the user's signals."""
    if signals["breach"]:
        return "pocket"
    strong = (signals["clear_ask"] and signals["fact_used"]
              and signals["boundary_kept"] and signals["next_step"])
    if strong or (strong_streak >= 1 and signals["clear_ask"]
                  and signals["boundary_kept"] and signals["next_step"]):
        return "accept"
    if signals["delay"] and not signals["clear_ask"]:
        return "delay"
    if signals["next_step"] and signals["clear_ask"]:
        return "wriggle"
    if signals["fact_used"] and not signals["clear_ask"]:
        return "fact_challenge"
    if signals["clear_ask"] and signals["boundary_kept"]:
        # Rotate pressure styles so the counterpart never repeats itself.
        for t in ("partial_offer", "guilt", "paperwork", "fact_challenge"):
            if t not in history_tactics[-2:]:
                return t
        return "partial_offer"
    if signals["clear_ask"]:
        return "partial_offer"
    if signals["fact_used"]:
        return "fact_challenge"
    return "press"


def counterpart_reply(brief, user_text, signals, history_tactics, strong_streak):
    tactic = choose_tactic(signals, history_tactics, strong_streak)
    lines = brief["tactics"].get(tactic) or brief["tactics"]["press"]
    used = history_tactics.count(tactic)
    line = lines[used % len(lines)]
    offer = signals.get("offer")
    text = line.format(
        offer=_fmt_offer(brief, offer),
        lower=_lower_offer(brief, offer),
        amount=_accept_amount(brief, signals),
        date=_accept_date(user_text),
    )
    return {"tactic": tactic, "text": text, "accepted": tactic == "accept"}
