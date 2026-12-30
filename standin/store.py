"""SQLite state on the Sprite disk. Survives sleep, no external service."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, created REAL, scenario TEXT, brief TEXT,
  branch_of TEXT, branch_point INTEGER, status TEXT, score INTEGER);
CREATE TABLE IF NOT EXISTS turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT, idx INTEGER,
  role TEXT, text TEXT, tactic TEXT, marks TEXT, signals TEXT, score INTEGER);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT, role TEXT,
  text TEXT, created REAL);
CREATE TABLE IF NOT EXISTS connector_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT, method TEXT,
  path TEXT, http INTEGER, latency_ms REAL, detail TEXT, created REAL);
CREATE TABLE IF NOT EXISTS eval_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created REAL, result TEXT);
CREATE TABLE IF NOT EXISTS automation_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created REAL, kind TEXT,
  result TEXT, exit_code INTEGER);
"""


class Store:
    def __init__(self, path=None):
        path = path or os.environ.get(
            "STANDIN_DB",
            os.path.join(os.path.dirname(os.path.dirname(
                os.path.abspath(__file__))), "data", "standin.db"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.Lock()
        with self.lock:
            self.db.executescript(SCHEMA)
            self.db.commit()

    def _write(self, sql, args):
        with self.lock:
            cur = self.db.execute(sql, args)
            self.db.commit()
            return cur.lastrowid

    def _read(self, sql, args=()):
        with self.lock:
            return [dict(r) for r in self.db.execute(sql, args).fetchall()]

    # sessions ------------------------------------------------------------
    def create_session(self, scenario, brief, branch_of=None, branch_point=None):
        sid = uuid.uuid4().hex[:12]
        self._write(
            "INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)",
            (sid, time.time(), scenario, json.dumps(brief), branch_of,
             branch_point, "open", 0))
        return sid

    def get_session(self, sid):
        rows = self._read("SELECT * FROM sessions WHERE id=?", (sid,))
        if not rows:
            return None
        s = rows[0]
        s["brief"] = json.loads(s["brief"])
        s["turns"] = self.turns(sid)
        s["notes"] = self._read(
            "SELECT role,text,created FROM notes WHERE session=? ORDER BY id",
            (sid,))
        s["branches"] = self._read(
            "SELECT id,branch_point,score,status,created FROM sessions "
            "WHERE branch_of=? ORDER BY created", (sid,))
        return s

    def set_session(self, sid, status=None, score=None):
        if status is not None:
            self._write("UPDATE sessions SET status=? WHERE id=?", (status, sid))
        if score is not None:
            self._write("UPDATE sessions SET score=? WHERE id=?", (score, sid))

    def list_sessions(self, limit=20):
        return self._read(
            "SELECT id,created,scenario,branch_of,branch_point,status,score "
            "FROM sessions ORDER BY created DESC LIMIT ?", (limit,))

    # turns ---------------------------------------------------------------
    def add_turn(self, sid, role, text, tactic=None, marks=None,
                 signals=None, score=None):
        idx = self._read("SELECT COUNT(*) AS n FROM turns WHERE session=?",
                         (sid,))[0]["n"]
        self._write(
            "INSERT INTO turns (session,idx,role,text,tactic,marks,signals,score)"
            " VALUES (?,?,?,?,?,?,?,?)",
            (sid, idx, role, text, tactic, json.dumps(marks or []),
             json.dumps(signals or {}), score))
        return idx

    def turns(self, sid):
        rows = self._read(
            "SELECT idx,role,text,tactic,marks,signals,score FROM turns "
            "WHERE session=? ORDER BY idx", (sid,))
        for r in rows:
            r["marks"] = json.loads(r["marks"])
            r["signals"] = json.loads(r["signals"])
        return rows

    def add_note(self, sid, role, text):
        self._write("INSERT INTO notes (session,role,text,created) VALUES (?,?,?,?)",
                    (sid, role, text, time.time()))

    # proof ---------------------------------------------------------------
    def record_call(self, provider, method, path, http, latency, detail):
        self._write(
            "INSERT INTO connector_calls (provider,method,path,http,latency_ms,"
            "detail,created) VALUES (?,?,?,?,?,?,?)",
            (provider, method, path, http, latency, detail, time.time()))

    def recent_calls(self, limit=12):
        return self._read(
            "SELECT provider,method,path,http,latency_ms,created "
            "FROM connector_calls ORDER BY id DESC LIMIT ?", (limit,))

    def save_eval(self, result):
        self._write("INSERT INTO eval_runs (created,result) VALUES (?,?)",
                    (time.time(), json.dumps(result)))

    def latest_eval(self):
        rows = self._read(
            "SELECT created,result FROM eval_runs ORDER BY id DESC LIMIT 1")
        if not rows:
            return None
        return {"created": rows[0]["created"],
                "result": json.loads(rows[0]["result"])}

    def save_automation(self, kind, result, exit_code=0):
        self._write(
            "INSERT INTO automation_runs (created,kind,result,exit_code) "
            "VALUES (?,?,?,?)",
            (time.time(), kind, json.dumps(result), exit_code))

    def latest_automation(self):
        rows = self._read(
            "SELECT created,kind,result,exit_code FROM automation_runs "
            "ORDER BY id DESC LIMIT 1")
        if not rows:
            return None
        r = rows[0]
        r["result"] = json.loads(r["result"])
        return r
