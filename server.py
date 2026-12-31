#!/usr/bin/env python3
"""The Stand-In server. Python standard library only.

Runs identically on a laptop and on a Fly.io Sprite:
  PORT=8080 python3 server.py
"""
from __future__ import annotations

import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from standin.connectors import PROVIDERS, ROLES, Gateway, NotConnected
from standin.evals import run_eval
from standin.letter import build_letter, commitments
from standin.retrieval import local_ask
from standin.scenarios import SCENARIOS, build_custom_brief, public_scenarios
from standin.scoring import score_turn
from standin.store import Store
from standin.tactics import counterpart_reply

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
STORE = Store()
GATEWAY = Gateway(record=STORE.record_call)

STATIC_TYPES = {".html": "text/html; charset=utf-8",
                ".css": "text/css; charset=utf-8",
                ".js": "text/javascript; charset=utf-8",
                ".svg": "image/svg+xml"}


def session_score(turns):
    scored = [t["score"] for t in turns
              if t["role"] == "user" and t["score"] is not None]
    if not scored:
        return 0
    return round(sum(scored) / len(scored))


def public_session(s):
    brief = s["brief"]
    return {
        "id": s["id"], "scenario": s["scenario"], "status": s["status"],
        "score": session_score(s["turns"]),
        "branch_of": s["branch_of"], "branch_point": s["branch_point"],
        "branches": s["branches"], "notes": s["notes"],
        "brief": {k: brief[k] for k in
                  ("id", "title", "counterpart", "counterpart_short",
                   "goal", "floor", "facts") if k in brief},
        "demo_brief": brief.get("demo_brief", s["scenario"] != "custom"),
        "turns": s["turns"],
        "commitments": commitments(s["turns"]),
    }


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    # helpers -------------------------------------------------------------
    def role(self):
        r = self.headers.get("X-Standin-Role", "guest").lower()
        return r if r in ROLES else "guest"

    def can(self, action):
        return ROLES[self.role()][action]

    def send_json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def read_json(self):
        raw = self.read_body()
        if not raw:
            return {}
        try:
            return json.loads(raw)
        except ValueError:
            return {}

    def forbid(self, action):
        self.send_json({"error": f"Role {self.role()} cannot {action}. "
                                 f"Switch role in the Brief page."}, 403)

    # routing -------------------------------------------------------------
    def do_GET(self):
        parsed = urlparse(self.path)
        path, qs = parsed.path, parse_qs(parsed.query)
        try:
            if path in ("/", "/index.html"):
                return self.serve_static("index.html")
            if path.startswith("/static/"):
                return self.serve_static(path[len("/static/"):])
            if path == "/api/health":
                return self.send_json({"ok": True, "service": "the-stand-in",
                                       "time": time.time()})
            if path == "/api/scenarios":
                return self.send_json({"scenarios": public_scenarios()})
            if path == "/api/connectors":
                return self.send_json({
                    "connectors": [GATEWAY.probe(p) for p in PROVIDERS],
                    "roles": ROLES, "workos_auth_url": GATEWAY.workos_auth_url()})
            if path == "/api/roles":
                return self.send_json({"roles": ROLES,
                                       "workos_auth_url": GATEWAY.workos_auth_url()})
            if path == "/api/proof":
                return self.proof(fast=qs.get("fast", [""])[0] == "1")
            if path == "/api/eval":
                latest = STORE.latest_eval()
                return self.send_json({"latest": latest})
            if path == "/api/automation":
                return self.send_json({"last_run": STORE.latest_automation()})
            m = re.match(r"^/api/sessions/([\w]+)$", path)
            if m:
                s = STORE.get_session(m.group(1))
                if not s:
                    return self.send_json({"error": "No such session."}, 404)
                return self.send_json(public_session(s))
            m = re.match(r"^/api/sessions/([\w]+)/letter$", path)
            if m:
                if not self.can("download"):
                    return self.forbid("download the letter")
                s = STORE.get_session(m.group(1))
                if not s:
                    return self.send_json({"error": "No such session."}, 404)
                letter = build_letter(s["brief"], s["turns"],
                                      session_score(s["turns"]))
                body = letter.encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Disposition",
                                 "attachment; filename=stand-in-letter.txt")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if path == "/api/box/list":
                try:
                    status, data, latency = GATEWAY.box_list()
                    return self.send_json({"http": status, "data": data,
                                           "latency_ms": latency})
                except NotConnected:
                    return self.send_json(
                        {"error": "Box connector NOT CONNECTED."}, 503)
            if path == "/api/github/proof":
                try:
                    status, data, latency = GATEWAY.github_user()
                    keep = {k: data.get(k) for k in
                            ("login", "name", "public_repos", "html_url")}
                    return self.send_json({"http": status, "user": keep,
                                           "latency_ms": latency})
                except NotConnected:
                    return self.send_json(
                        {"error": "GitHub connector NOT CONNECTED."}, 503)
            return self.send_json({"error": "Not found."}, 404)
        except BrokenPipeError:
            pass
        except Exception as e:  # keep the demo alive, report honestly
            return self.send_json({"error": f"{type(e).__name__}: {e}"}, 500)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            if path == "/api/sessions":
                return self.create_session()
            m = re.match(r"^/api/sessions/([\w]+)/turn$", path)
            if m:
                return self.take_turn(m.group(1))
            m = re.match(r"^/api/sessions/([\w]+)/rewind$", path)
            if m:
                return self.rewind(m.group(1))
            m = re.match(r"^/api/sessions/([\w]+)/note$", path)
            if m:
                return self.add_note(m.group(1))
            m = re.match(r"^/api/sessions/([\w]+)/ask$", path)
            if m:
                return self.ask_brief(m.group(1))
            m = re.match(r"^/api/sessions/([\w]+)/file$", path)
            if m:
                return self.file_to_box(m.group(1))
            m = re.match(r"^/api/sessions/([\w]+)/index$", path)
            if m:
                return self.index_brief(m.group(1))
            if path == "/api/eval/run":
                self.read_body()
                result = run_eval()
                STORE.save_eval(result)
                return self.send_json(result)
            if path == "/api/automation/drill":
                return self.drill()
            if path == "/api/voice/transcribe":
                return self.transcribe()
            if path == "/api/voice/speak":
                return self.speak()
            return self.send_json({"error": "Not found."}, 404)
        except BrokenPipeError:
            pass
        except Exception as e:
            return self.send_json({"error": f"{type(e).__name__}: {e}"}, 500)

    # actions -------------------------------------------------------------
    def serve_static(self, name):
        name = os.path.basename(name)
        full = os.path.join(STATIC, name)
        if not os.path.isfile(full):
            return self.send_json({"error": "Not found."}, 404)
        with open(full, "rb") as fh:
            body = fh.read()
        ext = os.path.splitext(name)[1]
        self.send_response(200)
        self.send_header("Content-Type",
                         STATIC_TYPES.get(ext, "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def create_session(self):
        if not self.can("rehearse"):
            return self.forbid("start a rehearsal")
        data = self.read_json()
        scenario = data.get("scenario", "landlord")
        if scenario == "custom":
            brief = build_custom_brief(
                data.get("counterpart", ""), data.get("goal", ""),
                data.get("facts", ""), data.get("floor", ""))
            if not brief["goal"]:
                return self.send_json(
                    {"error": "A custom brief needs a goal."}, 400)
        elif scenario in SCENARIOS:
            brief = SCENARIOS[scenario]
        else:
            return self.send_json({"error": "Unknown scenario."}, 400)
        sid = STORE.create_session(scenario, brief)
        STORE.add_turn(sid, "counterpart", brief["opening"], tactic="opening")
        return self.send_json(public_session(STORE.get_session(sid)), 201)

    def take_turn(self, sid):
        if not self.can("rehearse"):
            return self.forbid("take a turn")
        s = STORE.get_session(sid)
        if not s:
            return self.send_json({"error": "No such session."}, 404)
        text = (self.read_json().get("text") or "").strip()
        if not text:
            return self.send_json({"error": "Say something first."}, 400)
        brief = s["brief"]
        scored = score_turn(text, brief)
        STORE.add_turn(sid, "user", text, marks=scored["marks"],
                       signals=scored["signals"], score=scored["score"])
        tactics_used = [t["tactic"] for t in s["turns"] if t["tactic"]]
        strong_streak = 0
        for t in reversed(s["turns"]):
            if t["role"] != "user":
                continue
            sig = t["signals"]
            if sig.get("clear_ask") and sig.get("boundary_kept"):
                strong_streak += 1
            else:
                break
        reply = counterpart_reply(brief, text, scored["signals"],
                                  tactics_used, strong_streak)
        STORE.add_turn(sid, "counterpart", reply["text"],
                       tactic=reply["tactic"])
        if reply["accepted"]:
            STORE.set_session(sid, status="agreed")
        fresh = STORE.get_session(sid)
        STORE.set_session(sid, score=session_score(fresh["turns"]))
        out = public_session(fresh)
        out["last_marks"] = scored["marks"]
        out["last_reply"] = reply
        return self.send_json(out)

    def rewind(self, sid):
        if not self.can("rehearse"):
            return self.forbid("rewind")
        s = STORE.get_session(sid)
        if not s:
            return self.send_json({"error": "No such session."}, 404)
        data = self.read_json()
        target = data.get("turn_idx")
        user_turns = [t for t in s["turns"] if t["role"] == "user"]
        if target is None:
            breached = [t for t in user_turns if t["signals"].get("breach")]
            target = (breached[-1]["idx"] if breached
                      else (user_turns[-1]["idx"] if user_turns else None))
        if target is None:
            return self.send_json(
                {"error": "Nothing to rewind yet. Take a turn first."}, 400)
        new_id = STORE.create_session(s["scenario"], s["brief"],
                                      branch_of=sid, branch_point=target)
        for t in s["turns"]:
            if t["idx"] < target:
                STORE.add_turn(new_id, t["role"], t["text"],
                               tactic=t["tactic"], marks=t["marks"],
                               signals=t["signals"], score=t["score"])
        fresh = STORE.get_session(new_id)
        STORE.set_session(new_id, score=session_score(fresh["turns"]))
        out = public_session(STORE.get_session(new_id))
        out["rewound_from"] = sid
        out["rewound_turn"] = target
        return self.send_json(out, 201)

    def add_note(self, sid):
        if not self.can("coach_note"):
            return self.forbid("add a coach note")
        if not STORE.get_session(sid):
            return self.send_json({"error": "No such session."}, 404)
        text = (self.read_json().get("text") or "").strip()
        if not text:
            return self.send_json({"error": "Note is empty."}, 400)
        STORE.add_note(sid, self.role(), text)
        return self.send_json(public_session(STORE.get_session(sid)))

    def ask_brief(self, sid):
        s = STORE.get_session(sid)
        if not s:
            return self.send_json({"error": "No such session."}, 404)
        question = (self.read_json().get("question") or "").strip()
        if not question:
            return self.send_json({"error": "Ask a question first."}, 400)
        def query():
            status, data, latency = GATEWAY.pinecone_query(question, sid)
            citations = []
            for m in data.get("matches", []):
                meta = m.get("metadata", {})
                if m.get("score", 0) >= 0.35 and meta.get("text"):
                    citations.append({"fact_id": meta.get("fact_id"),
                                      "text": meta["text"],
                                      "score": round(m["score"], 3)})
            return status, latency, citations
        try:
            status, latency, citations = query()
            if not citations:
                # Facts for a new session may not be indexed yet. Index
                # automatically, then ask Pinecone again before refusing.
                GATEWAY.pinecone_upsert_facts(s["brief"], sid)
                status, latency, citations = query()
            if not citations:
                local = local_ask(s["brief"], question)
                local["http"] = status
                local["latency_ms"] = latency
                return self.send_json(local)
            return self.send_json({
                "answer": citations[0]["text"], "refused": False,
                "source": "PINECONE", "citations": citations,
                "http": status, "latency_ms": latency})
        except Exception:
            # Connector missing or gateway error: honest LOCAL contract.
            return self.send_json(local_ask(s["brief"], question))

    def index_brief(self, sid):
        self.read_body()
        s = STORE.get_session(sid)
        if not s:
            return self.send_json({"error": "No such session."}, 404)
        try:
            status, data, latency = GATEWAY.pinecone_upsert_facts(
                s["brief"], sid)
            return self.send_json({"http": status, "data": data,
                                   "latency_ms": latency,
                                   "source": "PINECONE"})
        except NotConnected:
            return self.send_json(
                {"error": "Pinecone connector NOT CONNECTED. "
                          "Ask-the-brief runs locally and is labelled LOCAL.",
                 "source": "LOCAL"}, 503)

    def file_to_box(self, sid):
        if not self.can("file_box"):
            return self.forbid("file to Box")
        s = STORE.get_session(sid)
        if not s:
            return self.send_json({"error": "No such session."}, 404)
        kind = (self.read_json().get("kind") or "letter")
        score = session_score(s["turns"])
        if kind == "scorecard":
            lines = [f"The Stand-In scorecard: {s['brief']['title']}",
                     f"Session {sid}  Score {score}/100", ""]
            for t in s["turns"]:
                lines.append(f"[{t['idx']}] {t['role']}: {t['text']}")
                for m in t["marks"]:
                    lines.append(f"    {m['kind']} {m['points']:+d}: {m['reason']}")
            content = "\n".join(lines) + "\n"
            filename = f"stand-in-scorecard-{sid}.txt"
        else:
            content = build_letter(s["brief"], s["turns"], score)
            filename = f"stand-in-letter-{sid}.txt"
        try:
            status, data, latency = GATEWAY.box_upload(filename, content)
            return self.send_json({"http": status, "file": filename,
                                   "data": data, "latency_ms": latency})
        except NotConnected:
            return self.send_json(
                {"error": "Box connector NOT CONNECTED. "
                          "Download the letter instead; nothing was filed."},
                503)

    def drill(self):
        token = os.environ.get("STANDIN_DRILL_TOKEN", "")
        if token and self.headers.get("X-Standin-Drill-Token") != token:
            # Cron on the Sprite carries the token; browsers use owner role.
            if not self.can("drill"):
                return self.forbid("run the nightly drill")
        elif not token and not self.can("drill"):
            return self.forbid("run the nightly drill")
        self.read_body()
        sessions = STORE.list_sessions(30)
        scored = [s for s in sessions if s["score"]]
        weakest = "clear ask"
        breach_sessions = 0
        for s in sessions[:10]:
            full = STORE.get_session(s["id"])
            if any(t["signals"].get("breach") for t in full["turns"]):
                breach_sessions += 1
        if breach_sessions:
            weakest = "boundary holding"
        elif scored and scored[0]["score"] < 60:
            weakest = "dated next step"
        scenario = "landlord"
        brief = SCENARIOS[scenario]
        sid = STORE.create_session(scenario, brief)
        STORE.add_turn(sid, "counterpart", brief["opening"], tactic="opening")
        result = {
            "kind": "nightly_drill", "focus": weakest,
            "drill_session": sid,
            "prompt": (f"Tonight's drill: {weakest}. "
                       f"{brief['counterpart_short']} opens with a low offer. "
                       f"Hold the ${brief['floor']['amount']} floor, name a fact, "
                       f"and land a dated next step."),
            "sessions_reviewed": len(sessions),
            "breach_sessions_recent": breach_sessions,
        }
        STORE.save_automation("nightly_drill", result, 0)
        return self.send_json(result)

    def transcribe(self):
        audio = self.read_body()
        if not audio:
            return self.send_json({"error": "No audio received."}, 400)
        if len(audio) > 5_000_000:
            return self.send_json({"error": "Audio too long. Keep it under a minute."}, 413)
        try:
            status, transcript, latency = GATEWAY.transcribe(
                audio, self.headers.get("Content-Type", "audio/webm"))
            if status >= 300 or not transcript:
                return self.send_json(
                    {"error": f"Deepgram returned HTTP {status} with no transcript.",
                     "http": status}, 502)
            return self.send_json({"transcript": transcript, "http": status,
                                   "latency_ms": latency, "source": "DEEPGRAM"})
        except NotConnected:
            return self.send_json(
                {"error": "Deepgram connector NOT CONNECTED. "
                          "Text mode is fully equal; type your line.",
                 "status": "NOT CONNECTED"}, 503)

    def speak(self):
        text = (self.read_json().get("text") or "").strip()
        if not text:
            return self.send_json({"error": "Nothing to speak."}, 400)
        try:
            status, payload, ctype, latency = GATEWAY.speak(text)
            if status >= 300:
                return self.send_json(
                    {"error": f"Deepgram TTS returned HTTP {status}."}, 502)
            self.send_response(200)
            self.send_header("Content-Type", ctype or "audio/mpeg")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("X-Standin-Latency-Ms", str(latency))
            self.end_headers()
            self.wfile.write(payload)
        except NotConnected:
            return self.send_json(
                {"error": "Deepgram connector NOT CONNECTED. "
                          "The counterpart line stays on screen as text.",
                 "status": "NOT CONNECTED"}, 503)

    def proof(self, fast=False):
        sessions = STORE.list_sessions(20)
        scored = [s for s in reversed(sessions) if s["score"]]
        improvement = None
        if len(scored) >= 2:
            improvement = {"first_score": scored[0]["score"],
                           "latest_score": scored[-1]["score"],
                           "delta": scored[-1]["score"] - scored[0]["score"],
                           "sessions_scored": len(scored)}
        return self.send_json({
            "connectors": [] if fast else [GATEWAY.probe(p) for p in PROVIDERS],
            "recent_calls": STORE.recent_calls(),
            "sessions": sessions,
            "improvement": improvement,
            "eval": STORE.latest_eval(),
            "automation": STORE.latest_automation(),
            "roles": ROLES,
            "workos_auth_url": GATEWAY.workos_auth_url(),
        })


def main():
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"The Stand-In listening on 0.0.0.0:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
