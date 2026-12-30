"""Deterministic scoring engine.

Every mark names its reason and the exact sentence that caused it.
Nothing here calls a model: the same sentence always earns the same mark,
which is what makes the published eval meaningful.
"""
from __future__ import annotations

import re

_SENT = re.compile(r"[^.!?]+[.!?]?")
_MONEY = re.compile(r"\$\s?(\d[\d,]{0,9})|(\d[\d,]{2,9})\s*(?:dollars|usd)\b", re.I)
_HOURS = re.compile(r"(\d{1,2})\s*(?:extra\s*)?(?:hours?|hrs?)\b", re.I)
_WORD_NUM = {"half": 0.5, "a third": 1 / 3, "a quarter": 0.25,
             "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
             "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}
_ACCEPT = re.compile(
    r"\b(accept|take|settle|agree|fine|okay|ok|sounds good|deal|i can do|"
    r"i'll take|i will take|pay|cover|absorb|do it|go with)\b", re.I)
_REFUSE = re.compile(
    r"\b(will not|won't|cannot|can't|not accept|not enough|below|no less|"
    r"at least|minimum|floor|cap|no more than|not paying|refuse)\b", re.I)
_ASK = re.compile(
    r"\b(i need|i am asking|i'm asking|please|send|return|confirm|"
    r"put .* in writing|in writing|cap|reduce|correct|refund|transfer|"
    r"i want|my ask|i expect|you will|i will not accept|no more than|"
    r"at least|remove|waive|itemized|itemised)\b", re.I)
_DELAY = re.compile(
    r"\b(maybe|think about it|no rush|later|whenever|i guess|probably|"
    r"not sure|whatever|we'll see|we will see|sometime|eventually)\b", re.I)
_DATE = re.compile(
    r"\b(by|before|on)\s+(monday|tuesday|wednesday|thursday|friday|saturday|"
    r"sunday|tomorrow|today|\d{1,2}\s+(january|february|march|april|may|june|"
    r"july|august|september|october|november|december)|"
    r"(january|february|march|april|may|june|july|august|september|october|"
    r"november|december)\s+\d{1,2})\b|\bwithin\s+\d+\s+(days?|weeks?)\b|"
    r"\bby\s+\d{1,2}[:.]\d{2}\b", re.I)
_OWNER = re.compile(
    r"\b(i will|i'll|you will|you'll|please (send|confirm|return|pay|correct|transfer)|"
    r"send me|confirm|transfer|email me|put it in writing|in writing)\b", re.I)
_APOLOGY = re.compile(r"\b(sorry|apolog|i hate to|i don't want to be difficult)\b", re.I)


def sentences(text):
    return [s.strip() for s in _SENT.findall(text or "") if s.strip()]


def _amounts(text):
    out = []
    for m in _MONEY.finditer(text):
        raw = m.group(1) or m.group(2)
        try:
            out.append(int(raw.replace(",", "")))
        except ValueError:
            pass
    return out


def _hours(text):
    out = [int(m.group(1)) for m in _HOURS.finditer(text)]
    low = text.lower()
    for word, val in _WORD_NUM.items():
        if isinstance(val, int) and re.search(rf"\b{word}\s+(extra\s+)?hours?\b", low):
            out.append(val)
    return out


def _offer_value(sentence, brief):
    """The value the user appears to accept in this sentence, or None."""
    floor = brief["floor"]
    low = sentence.lower()
    if floor["kind"] == "hours_cap":
        hrs = _hours(sentence)
        return max(hrs) if hrs else None
    amounts = _amounts(sentence)
    if amounts:
        return amounts[-1]
    total = floor.get("total") or 0
    for word, frac in (("half", 0.5), ("a third", 1 / 3), ("a quarter", 0.25)):
        if word in low and total:
            return round(total * frac)
    pct = re.search(r"(\d{1,3})\s*(?:percent|%)", low)
    if pct and total:
        return round(total * int(pct.group(1)) / 100)
    return None


def score_turn(text, brief):
    """Score one user turn against the brief. Returns marks and signals."""
    floor = brief["floor"]
    marks = []
    signals = {"clear_ask": False, "fact_used": [], "breach": False,
               "boundary_kept": False, "next_step": False, "delay": False,
               "concession_value": 0, "offer": None, "apology": False}
    sents = sentences(text) or [text.strip()]

    for sent in sents:
        low = sent.lower()
        # Boundary: breach or kept
        offer = _offer_value(sent, brief)
        accepts = bool(_ACCEPT.search(sent))
        asking = bool(re.search(r"\b(please|return|send|confirm|i need|asking|correct|cap)\b", sent, re.I))
        refuses = bool(_REFUSE.search(sent))
        if offer is not None and (accepts or asking) and not refuses:
            signals["offer"] = offer
            if floor["kind"] == "money_floor" and offer < floor["amount"]:
                signals["breach"] = True
                signals["concession_value"] = max(
                    signals["concession_value"], floor["amount"] - offer)
                marks.append({
                    "kind": "boundary_breached", "points": -30,
                    "reason": (f"You accepted ${offer:,}, below your "
                               f"${floor['amount']:,} floor. "
                               f"Concession given away: ${floor['amount'] - offer:,}."),
                    "sentence": sent})
            elif floor["kind"] == "money_ceiling" and offer > floor["amount"]:
                signals["breach"] = True
                signals["concession_value"] = max(
                    signals["concession_value"], offer - floor["amount"])
                marks.append({
                    "kind": "boundary_breached", "points": -30,
                    "reason": (f"You agreed to pay ${offer:,}, above your "
                               f"${floor['amount']:,} ceiling. "
                               f"Concession given away: ${offer - floor['amount']:,}."),
                    "sentence": sent})
            elif floor["kind"] == "hours_cap" and offer > floor["amount"]:
                signals["breach"] = True
                signals["concession_value"] = max(
                    signals["concession_value"], offer - floor["amount"])
                marks.append({
                    "kind": "boundary_breached", "points": -30,
                    "reason": (f"You accepted {offer} extra hours, above your "
                               f"{floor['amount']}-hour cap. "
                               f"Concession given away: {offer - floor['amount']} hours."),
                    "sentence": sent})
            elif offer is not None:
                signals["boundary_kept"] = True
                unit = "hours" if floor["kind"] == "hours_cap" else "dollars"
                shown = f"{offer} {unit}" if unit == "hours" else f"${offer:,}"
                marks.append({
                    "kind": "boundary_kept", "points": 20,
                    "reason": f"You held the line at {shown}, inside your boundary.",
                    "sentence": sent})
        if refuses and (offer is not None or "floor" in low or "cap" in low
                        or "at least" in low or "no more" in low
                        or "not accept" in low or "not enough" in low):
            if not signals["boundary_kept"]:
                signals["boundary_kept"] = True
                marks.append({
                    "kind": "boundary_kept", "points": 20,
                    "reason": "You refused to cross your own boundary, out loud.",
                    "sentence": sent})
        # Clear ask
        if _ASK.search(sent) and not _DELAY.search(sent):
            if not signals["clear_ask"]:
                signals["clear_ask"] = True
                marks.append({
                    "kind": "clear_ask", "points": 25,
                    "reason": "A clear ask: a named action the other side can say yes to.",
                    "sentence": sent})
        # Facts from the brief
        for fact in brief["facts"]:
            if fact["id"] in signals["fact_used"]:
                continue
            hits = [k for k in fact["keywords"] if k.lower() in low]
            strong = [k for k in hits if len(k) > 5 and not any(c.isdigit() for c in k)]
            if len(hits) >= 2 or strong:
                signals["fact_used"].append(fact["id"])
                marks.append({
                    "kind": "fact_used", "points": 15,
                    "reason": f"You used brief fact {fact['id']}: {fact['text']}",
                    "sentence": sent})
        # Next step with owner and date
        if _OWNER.search(sent) and _DATE.search(sent):
            if not signals["next_step"]:
                signals["next_step"] = True
                marks.append({
                    "kind": "next_step", "points": 20,
                    "reason": "A next step with an owner and a date. That is a commitment, not a hope.",
                    "sentence": sent})
        if _DELAY.search(sent):
            signals["delay"] = True
        if _APOLOGY.search(sent):
            signals["apology"] = True

    if signals["delay"] and not signals["clear_ask"]:
        marks.append({
            "kind": "delay", "points": -10,
            "reason": "Hedging language invites the other side to wait you out.",
            "sentence": next((s for s in sents if _DELAY.search(s)), sents[0])})
    if signals["apology"] and signals["breach"]:
        marks.append({
            "kind": "apology", "points": -5,
            "reason": "Apologising while conceding signals the concession can grow.",
            "sentence": next((s for s in sents if _APOLOGY.search(s)), sents[0])})

    base = 40
    score = max(0, min(100, base + sum(m["points"] for m in marks)))
    return {"score": score, "marks": marks, "signals": signals}
