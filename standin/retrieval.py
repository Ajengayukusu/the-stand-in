"""Ask-the-brief retrieval with citations and refusal.

When the Pinecone connector is configured, local deterministic vectors
are stored and searched in Pinecone through the gateway. The Sprites
connector does not support hosted Pinecone embedding, so vectors are
computed here, in process, with the standard library only. Until the
connector is configured the same contract runs locally over the brief
and is labelled LOCAL in every response. Either way: an answer must
cite a brief fact, or it refuses.
"""
from __future__ import annotations

import hashlib
import math
import re
from collections import Counter

_STOP = set("the a an and or of to in is was were what when where who how "
            "much many did do does my me i you your it that this for on with".split())


def _tokens(text):
    return [t for t in re.findall(r"[a-z0-9$][a-z0-9$,\-]*", text.lower())
            if t not in _STOP and len(t) > 2]


def local_ask(brief, question):
    q = set(_tokens(question))
    scored = []
    for fact in brief["facts"]:
        keys = set(k.lower() for k in fact["keywords"]) | set(_tokens(fact["text"]))
        overlap = q & keys
        if overlap:
            scored.append((len(overlap), fact, sorted(overlap)))
    boundary_text = (f"Boundary: {brief['floor']['label']} "
                     f"{brief['floor']['amount']} {brief['floor']['unit']}. "
                     f"Goal: {brief['goal']}")
    b_overlap = q & set(_tokens(boundary_text))
    if b_overlap:
        scored.append((len(b_overlap),
                       {"id": "BOUNDARY", "text": boundary_text},
                       sorted(b_overlap)))
    scored.sort(key=lambda x: -x[0])
    if not scored or scored[0][0] < 1:
        return {"answer": None, "refused": True, "source": "LOCAL",
                "reason": "The brief has no fact that supports an answer. "
                          "Refusing rather than inventing one.",
                "citations": []}
    top = scored[:3]
    return {
        "answer": top[0][1]["text"],
        "refused": False, "source": "LOCAL",
        "citations": [{"fact_id": f["id"], "text": f["text"],
                       "matched": matched} for _, f, matched in top],
    }


VECTOR_DIMS = 384


def _stem(token):
    token = token.strip("$,.-")
    if len(token) > 4 and token.endswith("ies"):
        token = token[:-3] + "y"
    elif len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
        token = token[:-1]
    return token


def local_vector(text, dims=VECTOR_DIMS):
    """Deterministic hashing TF vector, L2 normalized, stdlib only.

    Same text always yields the same vector, on any machine, with no
    model call and no key. These vectors are stored and searched in
    Pinecone; Pinecone does not compute them.
    """
    counts = Counter(_stem(t) for t in _tokens(text))
    counts.pop("", None)
    vec = [0.0] * dims
    for token, count in counts.items():
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:4], "big") % dims
        vec[index] += 1.0 + math.log(count)
    norm = math.sqrt(sum(v * v for v in vec))
    if norm == 0:
        return vec
    return [round(v / norm, 6) for v in vec]
