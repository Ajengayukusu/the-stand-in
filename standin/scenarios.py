"""Scenario briefs for The Stand-In.

The three built-in briefs are demo briefs, labelled as such in the UI.
A custom brief is built entirely from what the user types: their facts,
their floor, and their goal. Counterpart tactics for a custom brief are
generated from those inputs, not from a canned script.
"""
from __future__ import annotations

import re


def _fact(fid, text, keywords):
    return {"id": fid, "text": text, "keywords": keywords}


SCENARIOS = {
    "landlord": {
        "id": "landlord",
        "title": "Landlord will not return my deposit",
        "counterpart": "Mr. Hale, your landlord",
        "counterpart_short": "Mr. Hale",
        "goal": "Get at least $800 of the $1,200 deposit back, with a payment date in writing.",
        "floor": {"label": "Floor", "amount": 800, "unit": "dollars",
                  "kind": "money_floor", "total": 1200},
        "facts": [
            _fact("F1", "Deposit paid was $1,200 on 1 March, receipt kept.",
                  ["1200", "1,200", "deposit", "receipt", "march"]),
            _fact("F2", "Move-out photos show the flat clean, dated 28 February.",
                  ["photo", "photos", "clean", "february", "move-out", "move out"]),
            _fact("F3", "The lease allows deductions only for documented damage.",
                  ["lease", "documented", "damage", "deduction", "deductions"]),
            _fact("F4", "No damage report was ever sent to you.",
                  ["damage report", "never sent", "no report", "itemized", "itemised"]),
        ],
        "opening": ("Look, the place needed work after you left. "
                    "I can send you $400 today and we call it settled. "
                    "That is fair, honestly."),
        "tactics": {
            "pocket": [
                "Good, we are getting somewhere. If {offer} works, surely a little less works too. "
                "Say {lower} and I transfer it right now, no paperwork.",
                "See, you are flexible. Let us not drag this out. {lower} today and everyone moves on.",
            ],
            "delay": [
                "No rush from my side. Take a few weeks to think. "
                "The offer might not still be there, but no rush.",
                "We can talk next month. I am travelling, then the accountant is away. "
                "These things take time.",
            ],
            "fact_challenge": [
                "Photos can show anything. My cleaner said the kitchen took hours. "
                "You are asking me to just take your word for it.",
                "The lease also says the flat must be returned in its original condition. "
                "It was not. That is the part people forget.",
            ],
            "partial_offer": [
                "I hear you. I could stretch to $650 if you sign a release today. "
                "That is genuinely my ceiling.",
                "What about $700, half now and half when the new tenant pays? "
                "You would have to trust me on the second half.",
            ],
            "guilt": [
                "I kept your rent flat for two years when everyone else raised theirs. "
                "I thought we had a good relationship.",
                "You know what tradespeople cost now. I am not a bank, "
                "I am one person with a mortgage.",
            ],
            "paperwork": [
                "If you want it formal, fine. Formal means invoices, inspections, "
                "and months. Nobody wins that way.",
                "I can send an itemized list, but it will not be short. "
                "Careful what you ask for.",
            ],
            "wriggle": [
                "A date? I cannot promise a date until the accountant clears it. "
                "Soon, though. Probably soon.",
                "Let us not pin it to a day. When it lands, it lands. "
                "You have my word.",
            ],
            "accept": [
                "Fine. {amount} by {date}, and I will confirm it in writing today. "
                "You drive a hard bargain.",
            ],
            "press": [
                "You keep saying that, but $400 is what the flat left me. "
                "What exactly are you asking for?",
                "I am not hearing a number I can work with. "
                "What do you actually want from me?",
            ],
        },
    },
    "manager": {
        "id": "manager",
        "title": "Manager keeps adding unpaid work",
        "counterpart": "Priya, your manager",
        "counterpart_short": "Priya",
        "goal": "Cap extra work at 2 hours a week unless it is paid or traded for time off.",
        "floor": {"label": "Cap", "amount": 2, "unit": "extra hours a week",
                  "kind": "hours_cap", "total": 10},
        "facts": [
            _fact("F1", "Your contract is 40 hours a week, overtime paid or time off in lieu.",
                  ["contract", "40 hours", "overtime", "time off in lieu", "toil"]),
            _fact("F2", "You logged 9 unpaid extra hours last week.",
                  ["9 hours", "nine hours", "logged", "last week", "unpaid"]),
            _fact("F3", "Two of the extra tasks belong to the vacant analyst role.",
                  ["analyst", "vacant", "vacancy", "role", "not my job"]),
            _fact("F4", "Your last review rated your core work as exceeding expectations.",
                  ["review", "exceeding", "expectations", "core work"]),
        ],
        "opening": ("Quick one. The board pack needs a rebuild and the analyst seat is "
                    "still empty. Can you just absorb both this week? "
                    "It is maybe six extra hours. You are the only one I trust with it."),
        "tactics": {
            "pocket": [
                "Great, thank you. Since {offer} is fine, can you also take the client "
                "call prep? It is only a couple more.",
                "Perfect. And while you are in there, the dashboard numbers need a "
                "second pair of eyes. Small thing.",
            ],
            "delay": [
                "Let us not make this a big process conversation now. "
                "Get through this week and we will revisit it sometime.",
                "We can talk about workload at your next review. "
                "For now, I just need this covered.",
            ],
            "fact_challenge": [
                "Everyone pitches in beyond their contract sometimes. "
                "That is what a team is. The log does not tell the whole story.",
                "The analyst role is frozen, not vacant by choice. "
                "Someone has to hold the work, and you are closest to it.",
            ],
            "partial_offer": [
                "What if I take the board pack off you and you keep the analyst tasks? "
                "That is about four hours. Fair split.",
                "I can offer a late start on Friday if you cover the six hours. "
                "That is real flexibility.",
            ],
            "guilt": [
                "I went to bat for your rating last cycle. "
                "I need you to go to bat for the team now.",
                "If this slips, it lands on me in front of the board. "
                "I am asking because I am exposed here.",
            ],
            "paperwork": [
                "If we formalize hours, everything slows down. "
                "Approvals, forms, finance. You would hate it too.",
                "HR will want a business case for overtime. "
                "That takes weeks and usually ends in no.",
            ],
            "wriggle": [
                "I cannot commit to a cap in writing, the work is too fluid. "
                "But I will keep an eye on it, I promise.",
                "Let us see how next week looks first. "
                "Pinning a number now helps nobody.",
            ],
            "accept": [
                "Okay. {amount} it is, and I will confirm by {date} in writing, "
                "including what comes off your plate.",
            ],
            "press": [
                "I am not sure what you are actually asking me to change. "
                "Say it plainly.",
                "So is that a yes for this week? I need to plan around your answer.",
            ],
        },
    },
    "clinic": {
        "id": "clinic",
        "title": "Clinic bill is higher than the quote",
        "counterpart": "Dana, clinic billing",
        "counterpart_short": "Dana",
        "goal": "Pay no more than the $450 written quote, with the corrected bill in writing.",
        "floor": {"label": "Ceiling", "amount": 450, "unit": "dollars",
                  "kind": "money_ceiling", "total": 780},
        "facts": [
            _fact("F1", "The written quote was $450 all-in, emailed before treatment.",
                  ["quote", "450", "all-in", "all in", "written", "emailed", "corrected"]),
            _fact("F2", "The final bill is $780 with a $330 facility fee never mentioned.",
                  ["780", "330", "facility fee", "never mentioned", "final bill"]),
            _fact("F3", "You signed consent for the quoted treatment only.",
                  ["consent", "signed", "quoted treatment", "only"]),
            _fact("F4", "The clinic advertises no-surprise billing on its website.",
                  ["no-surprise", "no surprise", "website", "advertis"]),
        ],
        "opening": ("I can see the balance here is $780. The quote was an estimate, "
                    "and the facility fee is standard. If you pay today I can take "
                    "10 percent off, so $702. Shall I take the card?"),
        "tactics": {
            "pocket": [
                "Since {offer} works, let us just settle the full balance on a plan. "
                "It saves everyone a dispute file.",
                "Good. I will note you accepted {offer}. "
                "The remaining balance can go on monthly payments.",
            ],
            "delay": [
                "You can take time, but the account ages at 30 days and "
                "collections is automatic after that. Just so you know.",
                "Disputes take six to eight weeks to review. "
                "Paying now is honestly the faster path.",
            ],
            "fact_challenge": [
                "A quote is not a contract. The consent form you signed covers "
                "additional facility charges in section four.",
                "The website language is marketing, not billing policy. "
                "The fee schedule is what governs.",
            ],
            "partial_offer": [
                "I can do $600 as a goodwill adjustment if you pay in full today. "
                "That is as low as my screen lets me go.",
                "What about $550, and I waive the late fee? "
                "You would need to decide on this call.",
            ],
            "guilt": [
                "The clinical team did excellent work for you. "
                "It feels unfair to them to fight over a facility fee.",
                "We held your slot when others were waiting. "
                "We looked after you that day.",
            ],
            "paperwork": [
                "A formal dispute means records requests and a review board. "
                "It rarely changes the number.",
                "I can mail the itemization, but it will show the same fee. "
                "Paper does not change policy.",
            ],
            "wriggle": [
                "I cannot put a corrected total in writing until review closes. "
                "You will just have to wait for the letter.",
                "A date for the corrected bill? Billing does not work to dates. "
                "It will arrive when it arrives.",
            ],
            "accept": [
                "Alright. {amount}, corrected bill confirmed in writing by {date}. "
                "I will close the dispute note on my side.",
            ],
            "press": [
                "I need a clear answer from you. Are you paying, "
                "or are you formally disputing?",
                "What exactly are you asking me to do with this balance?",
            ],
        },
    },
}


def public_scenarios():
    out = []
    for s in SCENARIOS.values():
        out.append({
            "id": s["id"], "title": s["title"], "counterpart": s["counterpart"],
            "goal": s["goal"], "floor": s["floor"], "facts": s["facts"],
            "demo_brief": True,
        })
    return out


_MONEY = re.compile(r"\$?\s?(\d[\d,]{1,9})(?:\s*(dollars|usd))?", re.I)


def build_custom_brief(counterpart, goal, facts_text, floor_text):
    """Build a brief and counterpart tactics from the user's own words."""
    facts = []
    for i, line in enumerate([l.strip(" -\t") for l in facts_text.splitlines() if l.strip()], 1):
        words = [w for w in re.findall(r"[a-z0-9$][a-z0-9$,\-]{2,}", line.lower())
                 if w not in ("the", "and", "was", "were", "with", "that", "this", "from", "have")]
        facts.append(_fact(f"F{i}", line, sorted(set(words))[:10]))
    if not facts:
        facts = [_fact("F1", goal, sorted(set(re.findall(r"[a-z]{4,}", goal.lower())))[:8])]
    m = _MONEY.search(floor_text.replace(",", ""))
    amount = int(m.group(1)) if m else 0
    kind = "money_floor"
    low = floor_text.lower()
    if any(w in low for w in ("no more", "at most", "ceiling", "maximum", "not pay over")):
        kind = "money_ceiling"
    if "hour" in low:
        kind = "hours_cap"
    floor = {"label": "Your floor", "amount": amount,
             "unit": "hours" if kind == "hours_cap" else "dollars",
             "kind": kind, "total": amount, "text": floor_text.strip()}
    name = counterpart.strip() or "The other side"
    short = name.split(",")[0].strip()
    opening = (f"Thanks for coming. I have thought about it, and I think we can "
               f"settle this quickly if you are reasonable. "
               f"What I can do is well short of {goal.rstrip('.').lower()}. "
               f"Take the easy version and we are done today.")
    tactics = {
        "pocket": [
            "Good, then we are close. If {offer} is acceptable, a little further "
            "should be too. Let us finish this now.",
            "See, you can bend. Bend a little more and neither of us has to "
            "keep talking about this.",
        ],
        "delay": [
            "There is no deadline on my side. Think it over for a few weeks. "
            "My offer may change, but there is no rush.",
            "Let us revisit this next month. Schedules are impossible right now.",
        ],
        "fact_challenge": [
            "That is your version of the facts. Mine looks different, and "
            "you are asking me to simply accept yours.",
            "You keep citing details. Details are not the whole picture, "
            "and the whole picture favours me.",
        ],
        "partial_offer": [
            "I can meet you partway, not all the way. Partway today, "
            "in exchange for closing this out.",
            "What if we split the difference? That is how reasonable people "
            "end these things.",
        ],
        "guilt": [
            "After everything, I expected more flexibility from you. "
            "This does not feel like good faith.",
            "You know my situation. Pushing me on this helps neither of us.",
        ],
        "paperwork": [
            "If you want it formal, formal it is. That means delays, "
            "forms, and a worse outcome for both of us.",
            "Putting it in writing cuts both ways. Careful what you start.",
        ],
        "wriggle": [
            "I cannot commit to a date. Soon. You have my word on soon.",
            "Pinning this down today is not realistic. Let it breathe.",
        ],
        "accept": [
            "Fine. {amount}, confirmed in writing by {date}. "
            "We are done here.",
        ],
        "press": [
            "I still do not know what you are actually asking for. Say it plainly.",
            "What exactly do you want me to do?",
        ],
    }
    return {
        "id": "custom", "title": goal.strip()[:90] or "Your conversation",
        "counterpart": name, "counterpart_short": short,
        "goal": goal.strip(), "floor": floor, "facts": facts,
        "opening": opening, "tactics": tactics, "demo_brief": False,
    }
