"""Sprites connector gateway clients.

Rules from the Fly.io connector docs, enforced here:
- The gateway base URL comes from discovery, never hardcoded by generation.
  Order: STANDIN_GATEWAY_<PROVIDER> env, then `sprite-env connectors find`.
- No Authorization header is ever sent from the Sprite. The gateway
  attaches the stored credential. There are no keys in this code.
- Status is whatever a real probe returned. Unconfigured means
  NOT CONNECTED, shown as-is. Nothing is faked.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
import urllib.error
import urllib.request
import uuid

from standin.retrieval import VECTOR_DIMS, local_vector

PROVIDERS = ("deepgram", "box", "pinecone", "workos", "github")

PROBES = {
    "github": ("GET", "/user"),
    "box": ("GET", "/2.0/folders/0/items?limit=5"),
    "pinecone": ("GET", "/indexes"),
    "deepgram": ("GET", "/v1/projects"),
    "workos": ("GET", "/user_management/users?limit=1"),
}

ROLES = {
    "guest": {"rehearse": True, "download": True, "coach_note": False,
              "file_box": False, "drill": False, "read": True},
    "viewer": {"rehearse": False, "download": False, "coach_note": False,
               "file_box": False, "drill": False, "read": True},
    "coach": {"rehearse": True, "download": True, "coach_note": True,
              "file_box": False, "drill": False, "read": True},
    "owner": {"rehearse": True, "download": True, "coach_note": True,
              "file_box": True, "drill": True, "read": True},
}


class NotConnected(Exception):
    def __init__(self, provider):
        super().__init__(f"{provider} connector is not configured")
        self.provider = provider


def discover(provider):
    """Return the gateway base URL for a provider, or None."""
    env = os.environ.get(f"STANDIN_GATEWAY_{provider.upper()}", "").strip()
    if env:
        return env.rstrip("/")
    exe = shutil.which("sprite-env")
    if exe:
        try:
            out = subprocess.run([exe, "connectors", "find", provider],
                                 capture_output=True, text=True, timeout=5)
            data = json.loads(out.stdout or "{}")
            conn = data.get("connector") or data
            if data.get("match") == "connected" or conn.get("gateway_base_url"):
                url = conn.get("gateway_base_url")
                if url:
                    return url.rstrip("/")
        except (ValueError, OSError, subprocess.TimeoutExpired):
            return None
    return None


class Gateway:
    """One client for every provider. Records every call for the proof panel."""

    def __init__(self, record=None):
        self.record = record or (lambda *a, **k: None)
        self._bases = {}

    def base(self, provider):
        if provider not in self._bases:
            self._bases[provider] = discover(provider)
        return self._bases[provider]

    def call(self, provider, method, path, body=None, content_type=None,
             timeout=20):
        base = self.base(provider)
        if not base:
            raise NotConnected(provider)
        url = base + path
        headers = {"Accept": "application/json"}
        if content_type:
            headers["Content-Type"] = content_type
        # Deliberately no Authorization header: the gateway holds the key.
        req = urllib.request.Request(url, data=body, method=method,
                                     headers=headers)
        start = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                payload = resp.read()
                status = resp.status
                ctype = resp.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            payload = e.read()
            status = e.code
            ctype = e.headers.get("Content-Type", "") if e.headers else ""
        except OSError as e:
            latency = round((time.perf_counter() - start) * 1000, 1)
            self.record(provider, method, path, 0, latency, str(e)[:200])
            raise
        latency = round((time.perf_counter() - start) * 1000, 1)
        self.record(provider, method, path, status, latency,
                    payload[:200].decode("utf-8", "replace"))
        return status, payload, ctype, latency

    def call_json(self, provider, method, path, obj=None):
        body = json.dumps(obj).encode() if obj is not None else None
        status, payload, _, latency = self.call(
            provider, method, path, body=body,
            content_type="application/json" if body else None)
        try:
            data = json.loads(payload or b"{}")
        except ValueError:
            data = {"raw": payload[:500].decode("utf-8", "replace")}
        return status, data, latency

    def probe(self, provider):
        base = self.base(provider)
        if not base:
            return {"provider": provider, "status": "NOT CONNECTED",
                    "detail": "No gateway base URL from discovery. "
                              "Connect it in the Fly dashboard and grant this Sprite.",
                    "http": None, "latency_ms": None}
        if provider == "deepgram":
            # The gateway allows listen and speak only, so the honest probe
            # is one tiny real speak call.
            try:
                status, payload, ctype, latency = self.speak("Ready.")
            except OSError as e:
                return {"provider": provider, "status": "ERROR",
                        "detail": str(e)[:200], "http": 0, "latency_ms": None}
            ok = 200 <= status < 300 and len(payload) > 1000
            return {"provider": provider,
                    "status": "CONNECTED" if ok else "ERROR",
                    "detail": f"POST /v1/speak returned {len(payload)} bytes "
                              f"of {ctype or 'audio'}",
                    "http": status, "latency_ms": latency}
        method, path = PROBES[provider]
        try:
            status, payload, _, latency = self.call(provider, method, path,
                                                    timeout=10)
        except OSError as e:
            return {"provider": provider, "status": "ERROR",
                    "detail": str(e)[:200], "http": 0, "latency_ms": None}
        ok = 200 <= status < 300
        return {"provider": provider,
                "status": "CONNECTED" if ok else "ERROR",
                "detail": payload[:160].decode("utf-8", "replace"),
                "http": status, "latency_ms": latency}

    # Deepgram ------------------------------------------------------------
    def transcribe(self, audio, content_type):
        status, data, latency = self.call_json_raw(
            "deepgram", "POST",
            "/v1/listen?model=nova-3&smart_format=true",
            audio, content_type or "audio/webm")
        transcript = ""
        try:
            transcript = (data["results"]["channels"][0]
                          ["alternatives"][0]["transcript"])
        except (KeyError, IndexError, TypeError):
            pass
        return status, transcript, latency

    def speak(self, text):
        body = json.dumps({"text": text[:1000]}).encode()
        return self.call("deepgram", "POST",
                         "/v1/speak?model=aura-2-thalia-en",
                         body=body, content_type="application/json")

    def call_json_raw(self, provider, method, path, body, content_type):
        status, payload, _, latency = self.call(
            provider, method, path, body=body, content_type=content_type)
        try:
            data = json.loads(payload or b"{}")
        except ValueError:
            data = {}
        return status, data, latency

    # Box -----------------------------------------------------------------
    def box_list(self, folder_id="0"):
        return self.call_json("box", "GET",
                              f"/2.0/folders/{folder_id}/items?limit=50")

    def box_upload(self, filename, content, folder_id="0"):
        boundary = "standin-" + uuid.uuid4().hex
        attrs = json.dumps({"name": filename,
                            "parent": {"id": str(folder_id)}})
        parts = [
            f"--{boundary}\r\nContent-Disposition: form-data; "
            f"name=\"attributes\"\r\n\r\n{attrs}\r\n".encode(),
            f"--{boundary}\r\nContent-Disposition: form-data; "
            f"name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: text/plain\r\n\r\n".encode(),
            content if isinstance(content, bytes) else content.encode(),
            f"\r\n--{boundary}--\r\n".encode(),
        ]
        status, payload, _, latency = self.call(
            "box", "POST", "/upload/files/content", body=b"".join(parts),
            content_type=f"multipart/form-data; boundary={boundary}")
        try:
            data = json.loads(payload or b"{}")
        except ValueError:
            data = {"raw": payload[:300].decode("utf-8", "replace")}
        return status, data, latency

    # Pinecone ------------------------------------------------------------
    def pinecone_index(self):
        return os.environ.get("STANDIN_PINECONE_INDEX", "stand-in-briefs")

    def pinecone_upsert_facts(self, brief, session_id):
        # Local deterministic vectors, stored and searched in Pinecone.
        # The connector gateway rejects hosted embedding, so no
        # /inference/embed call is ever made.
        entries = []
        for fact in brief["facts"]:
            embed_text = fact["text"] + " " + " ".join(fact.get("keywords", []))
            entries.append((fact["id"], fact["text"], embed_text))
        boundary_text = (f"Boundary: {brief['floor']['label']} "
                         f"{brief['floor']['amount']} {brief['floor']['unit']}. "
                         f"Goal: {brief['goal']}")
        entries.append(("BOUNDARY", boundary_text, boundary_text))
        vectors = [{
            "id": f"{session_id}-{fid}",
            "values": local_vector(embed_text, VECTOR_DIMS),
            "metadata": {"session": session_id, "fact_id": fid,
                         "text": text},
        } for fid, text, embed_text in entries]
        return self.call_json(
            "pinecone", "POST",
            f"/indexes/{self.pinecone_index()}/vectors/upsert",
            {"vectors": vectors, "namespace": "stand-in"})

    def pinecone_query(self, question, session_id):
        return self.call_json(
            "pinecone", "POST",
            f"/indexes/{self.pinecone_index()}/query",
            {"vector": local_vector(question, VECTOR_DIMS),
             "topK": 3, "includeMetadata": True,
             "namespace": "stand-in",
             "filter": {"session": {"$eq": session_id}}})

    # WorkOS --------------------------------------------------------------
    # Staging client id is not a secret. The secret key lives only in the
    # Sprites custom_api connector and never enters this process.
    WORKOS_CLIENT_ID = "client_01MB4565Y1H21BZJ4YNE8CF9Q1"
    WORKOS_REDIRECT_URI = "https://the-stand-in-catza.sprites.app"

    def workos_auth_url(self):
        client_id = (os.environ.get("STANDIN_WORKOS_CLIENT_ID")
                     or self.WORKOS_CLIENT_ID).strip()
        redirect = (os.environ.get("STANDIN_WORKOS_REDIRECT_URI")
                    or self.WORKOS_REDIRECT_URI).strip()
        if not client_id or not redirect:
            return None
        # Browser facing authorize URL, so the public WorkOS host, never
        # the sprite.internal gateway base.
        return ("https://api.workos.com/user_management/authorize"
                f"?client_id={client_id}&redirect_uri={redirect}"
                "&response_type=code&provider=authkit")

    # GitHub --------------------------------------------------------------
    def github_user(self):
        return self.call_json("github", "GET", "/user")
