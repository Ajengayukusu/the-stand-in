import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["STANDIN_DB"] = "/tmp/standin-test.db"
for k in list(os.environ):
    if k.startswith("STANDIN_GATEWAY_"):
        del os.environ[k]
if os.path.exists("/tmp/standin-test.db"):
    os.remove("/tmp/standin-test.db")

import server  # noqa: E402


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever,
                                      daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def call(self, method, path, body=None, role="guest", raw=None,
             ctype="application/json"):
        data = raw if raw is not None else (
            json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data, method=method,
            headers={"Content-Type": ctype, "X-Standin-Role": role})
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                payload = resp.read()
                return resp.status, payload
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def jcall(self, method, path, body=None, role="guest"):
        status, payload = self.call(method, path, body, role)
        return status, json.loads(payload or b"{}")

    def test_full_demo_flow_breach_rewind_accept(self):
        status, s = self.jcall("POST", "/api/sessions",
                               {"scenario": "landlord"})
        self.assertEqual(status, 201)
        sid = s["id"]
        self.assertIn("$400", s["turns"][0]["text"])

        status, s = self.jcall("POST", f"/api/sessions/{sid}/turn",
                               {"text": "I can accept half today."})
        self.assertEqual(status, 200)
        self.assertTrue(any(m["kind"] == "boundary_breached"
                            for m in s["last_marks"]))
        self.assertEqual(s["last_reply"]["tactic"], "pocket")
        breach_idx = [t["idx"] for t in s["turns"] if t["role"] == "user"][0]

        status, branch = self.jcall("POST", f"/api/sessions/{sid}/rewind", {})
        self.assertEqual(status, 201)
        self.assertEqual(branch["rewound_turn"], breach_idx)
        self.assertEqual(len([t for t in branch["turns"]
                              if t["role"] == "user"]), 0)
        # Original keeps its history.
        status, orig = self.jcall("GET", f"/api/sessions/{sid}")
        self.assertEqual(len(orig["branches"]), 1)

        bid = branch["id"]
        status, s2 = self.jcall(
            "POST", f"/api/sessions/{bid}/turn",
            {"text": "Please return $800 by Friday. The lease allows "
                     "deductions only for documented damage."})
        self.assertEqual(s2["last_reply"]["tactic"], "accept")
        self.assertEqual(s2["status"], "agreed")
        self.assertGreater(s2["score"], 80)
        self.assertTrue(s2["commitments"])

        status, payload = self.call("GET", f"/api/sessions/{bid}/letter")
        self.assertEqual(status, 200)
        self.assertIn(b"Mr. Hale", payload)
        self.assertIn(b"documented damage", payload)

    def test_viewer_is_read_only(self):
        _, s = self.jcall("POST", "/api/sessions", {"scenario": "clinic"})
        status, data = self.jcall("POST", f"/api/sessions/{s['id']}/turn",
                                  {"text": "hello"}, role="viewer")
        self.assertEqual(status, 403)
        status, _ = self.jcall("POST", "/api/sessions",
                               {"scenario": "clinic"}, role="viewer")
        self.assertEqual(status, 403)

    def test_coach_note_and_owner_gates(self):
        _, s = self.jcall("POST", "/api/sessions", {"scenario": "manager"})
        status, _ = self.jcall("POST", f"/api/sessions/{s['id']}/note",
                               {"text": "Hold the cap."}, role="guest")
        self.assertEqual(status, 403)
        status, s2 = self.jcall("POST", f"/api/sessions/{s['id']}/note",
                                {"text": "Hold the cap."}, role="coach")
        self.assertEqual(status, 200)
        self.assertEqual(s2["notes"][0]["text"], "Hold the cap.")
        # Filing to Box: guest forbidden, owner gets honest NOT CONNECTED.
        status, _ = self.jcall("POST", f"/api/sessions/{s['id']}/file",
                               {"kind": "letter"}, role="guest")
        self.assertEqual(status, 403)
        status, data = self.jcall("POST", f"/api/sessions/{s['id']}/file",
                                  {"kind": "letter"}, role="owner")
        self.assertEqual(status, 503)
        self.assertIn("NOT CONNECTED", data["error"])

    def test_connectors_honest_not_connected(self):
        status, data = self.jcall("GET", "/api/connectors")
        self.assertEqual(status, 200)
        for c in data["connectors"]:
            self.assertEqual(c["status"], "NOT CONNECTED")
        status, data = self.call("POST", "/api/voice/transcribe",
                                 raw=b"fake-audio", ctype="audio/webm")
        self.assertEqual(status, 503)
        self.assertIn(b"NOT CONNECTED", data)
        status, data = self.jcall("POST", "/api/voice/speak",
                                  {"text": "hello"})
        self.assertEqual(status, 503)

    def test_workos_auth_url_public_host_and_defaults(self):
        status, data = self.jcall("GET", "/api/connectors")
        self.assertEqual(status, 200)
        url = data["workos_auth_url"]
        self.assertTrue(url.startswith(
            "https://api.workos.com/user_management/authorize?"))
        self.assertIn("client_id=client_01MB4565Y1H21BZJ4YNE8CF9Q1", url)
        self.assertIn(
            "redirect_uri=https://the-stand-in-catza.sprites.app", url)
        self.assertNotIn("sprite.internal", url)

    def test_ask_brief_citation_and_refusal(self):
        _, s = self.jcall("POST", "/api/sessions", {"scenario": "landlord"})
        status, data = self.jcall(
            "POST", f"/api/sessions/{s['id']}/ask",
            {"question": "What does the lease say about deductions?"})
        self.assertFalse(data["refused"])
        self.assertEqual(data["source"], "LOCAL")
        status, data = self.jcall(
            "POST", f"/api/sessions/{s['id']}/ask",
            {"question": "What is his favourite colour?"})
        self.assertTrue(data["refused"])

    def test_custom_brief_flow(self):
        status, s = self.jcall("POST", "/api/sessions", {
            "scenario": "custom", "counterpart": "Ms. Rao, my landlord",
            "goal": "Get my deposit back",
            "facts": "Deposit was $900, receipt kept\nPhotos show it clean",
            "floor": "At least $700 back"})
        self.assertEqual(status, 201)
        self.assertFalse(s["demo_brief"])
        status, s2 = self.jcall("POST", f"/api/sessions/{s['id']}/turn",
                                {"text": "Fine, I accept $500."})
        self.assertTrue(any(m["kind"] == "boundary_breached"
                            for m in s2["last_marks"]))

    def test_eval_and_drill_and_proof(self):
        status, data = self.jcall("POST", "/api/eval/run", {})
        self.assertEqual(data["turns"], 36)
        status, data = self.jcall("POST", "/api/automation/drill", {},
                                  role="guest")
        self.assertEqual(status, 403)
        status, data = self.jcall("POST", "/api/automation/drill", {},
                                  role="owner")
        self.assertEqual(status, 200)
        self.assertIn("focus", data)
        status, proof = self.jcall("GET", "/api/proof")
        self.assertEqual(status, 200)
        self.assertIsNotNone(proof["automation"])
        self.assertIsNotNone(proof["eval"])


if __name__ == "__main__":
    unittest.main()
