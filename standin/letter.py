"""Follow-up letter and commitment list, built only from the real transcript."""
from __future__ import annotations

import re


def commitments(turns):
    """Extract commitments: dated next steps and counterpart acceptances."""
    out = []
    for t in turns:
        if t["role"] == "user":
            for m in t.get("marks", []):
                if m["kind"] == "next_step":
                    out.append({"owner": "You asked", "text": m["sentence"],
                                "source_turn": t["idx"]})
        if t["role"] == "counterpart" and t.get("tactic") == "accept":
            out.append({"owner": "They agreed", "text": t["text"],
                        "source_turn": t["idx"]})
    return out


def build_letter(brief, turns, score):
    user_turns = [t for t in turns if t["role"] == "user"]
    asks = [m["sentence"] for t in user_turns for m in t.get("marks", [])
            if m["kind"] == "clear_ask"]
    facts_used = []
    for t in user_turns:
        for m in t.get("marks", []):
            if m["kind"] == "fact_used":
                fid = re.search(r"fact (F\d+)", m["reason"])
                if fid and fid.group(1) not in facts_used:
                    facts_used.append(fid.group(1))
    fact_lines = [f["text"] for f in brief["facts"] if f["id"] in facts_used]
    commits = commitments(turns)
    breaches = [m for t in user_turns for m in t.get("marks", [])
                if m["kind"] == "boundary_breached"]
    name = brief["counterpart_short"]

    lines = []
    lines.append(f"Subject: Following up on {brief['title'].lower()}")
    lines.append("")
    lines.append(f"Dear {name},")
    lines.append("")
    lines.append("Thank you for speaking with me. I am writing to confirm "
                 "where we landed, so we both work from the same page.")
    lines.append("")
    lines.append(f"My goal remains: {brief['goal']}")
    if fact_lines:
        lines.append("")
        lines.append("The facts I am relying on:")
        for f in fact_lines:
            lines.append(f"- {f}")
    if asks:
        lines.append("")
        lines.append("What I asked for:")
        for a in dict.fromkeys(asks):
            lines.append(f"- {a}")
    if commits:
        lines.append("")
        lines.append("Commitments from our conversation:")
        for c in commits:
            lines.append(f"- {c['owner']}: {c['text']}")
    else:
        lines.append("")
        lines.append("We did not reach a dated commitment yet. "
                     "Please reply with the date you can meet, in writing.")
    if breaches:
        lines.append("")
        lines.append("One correction to my own words: I floated a number below "
                     "what I can accept. That was rehearsal, not agreement. "
                     f"My boundary stands as stated in my goal above.")
    lines.append("")
    lines.append("Please confirm by reply. If any line above is wrong, "
                 "tell me which one and what should replace it.")
    lines.append("")
    lines.append("Regards")
    lines.append("")
    lines.append(f"---")
    lines.append(f"Drafted by The Stand-In from your rehearsal transcript. "
                 f"Session score {score}/100. Edit before sending.")
    return "\n".join(lines) + "\n"
