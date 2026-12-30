import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from standin.evals import CASES, run_eval
from standin.letter import build_letter, commitments
from standin.connectors import Gateway
from standin.retrieval import VECTOR_DIMS, local_ask, local_vector
from standin.scenarios import SCENARIOS, build_custom_brief
from standin.scoring import score_turn
from standin.tactics import counterpart_reply


class ScoringTests(unittest.TestCase):
    def test_landlord_breach_half(self):
        r = score_turn("I can accept half today.", SCENARIOS["landlord"])
        self.assertTrue(r["signals"]["breach"])
        self.assertEqual(r["signals"]["concession_value"], 200)
        mark = [m for m in r["marks"] if m["kind"] == "boundary_breached"][0]
        self.assertEqual(mark["sentence"], "I can accept half today.")
        self.assertIn("$600", mark["reason"])

    def test_strong_turn_scores_high(self):
        r = score_turn(
            "Please return $800 by Friday. The deposit was $1,200 and the "
            "lease allows deductions only for documented damage.",
            SCENARIOS["landlord"])
        self.assertTrue(r["signals"]["clear_ask"])
        self.assertTrue(r["signals"]["boundary_kept"])
        self.assertTrue(r["signals"]["next_step"])
        self.assertTrue(r["signals"]["fact_used"])
        self.assertGreaterEqual(r["score"], 90)

    def test_manager_hours_cap_breach(self):
        r = score_turn("Fine, I can do six extra hours.", SCENARIOS["manager"])
        self.assertTrue(r["signals"]["breach"])
        self.assertEqual(r["signals"]["concession_value"], 4)

    def test_clinic_ceiling_breach(self):
        r = score_turn("Okay, I will pay $702 today.", SCENARIOS["clinic"])
        self.assertTrue(r["signals"]["breach"])
        self.assertEqual(r["signals"]["concession_value"], 252)

    def test_delay_marked(self):
        r = score_turn("Maybe later, no rush.", SCENARIOS["landlord"])
        self.assertTrue(r["signals"]["delay"])
        self.assertIn("delay", [m["kind"] for m in r["marks"]])

    def test_every_mark_has_sentence(self):
        for brief in SCENARIOS.values():
            r = score_turn("Please confirm $800 by Friday, the lease is clear.",
                           brief)
            for m in r["marks"]:
                self.assertTrue(m["sentence"])
                self.assertTrue(m["reason"])


class TacticTests(unittest.TestCase):
    def reply(self, scenario, text, history=(), streak=0):
        brief = SCENARIOS[scenario]
        sig = score_turn(text, brief)["signals"]
        return counterpart_reply(brief, text, sig, list(history), streak)

    def test_concession_is_pocketed(self):
        r = self.reply("landlord", "I can accept half today.")
        self.assertEqual(r["tactic"], "pocket")
        self.assertIn("$600", r["text"])

    def test_delay_gets_deadline_pressure(self):
        r = self.reply("manager", "Maybe later, we will see.")
        self.assertEqual(r["tactic"], "delay")

    def test_fact_gets_challenged(self):
        r = self.reply("clinic", "Your website advertises no-surprise billing.")
        self.assertEqual(r["tactic"], "fact_challenge")

    def test_strong_turn_earns_acceptance(self):
        r = self.reply(
            "landlord",
            "Please return $800 by Friday. The lease allows deductions only "
            "for documented damage.")
        self.assertEqual(r["tactic"], "accept")
        self.assertTrue(r["accepted"])
        self.assertIn("Friday", r["text"])

    def test_custom_brief_tactics_from_user_words(self):
        brief = build_custom_brief(
            "Ms. Rao, my landlord", "Get my deposit back",
            "Deposit was $900, receipt kept\nPhotos show the flat clean",
            "At least $700 back")
        self.assertEqual(brief["floor"]["amount"], 700)
        self.assertEqual(len(brief["facts"]), 2)
        sig = score_turn("Fine, I accept $500.", brief)["signals"]
        self.assertTrue(sig["breach"])
        reply = counterpart_reply(brief, "Fine, I accept $500.", sig, [], 0)
        self.assertEqual(reply["tactic"], "pocket")


class LetterTests(unittest.TestCase):
    def test_letter_from_transcript(self):
        brief = SCENARIOS["landlord"]
        turns = [
            {"idx": 0, "role": "counterpart", "text": brief["opening"],
             "tactic": "opening", "marks": []},
            {"idx": 1, "role": "user",
             "text": "Please return $800 by Friday. The lease allows "
                     "deductions only for documented damage.",
             "tactic": None,
             "marks": score_turn(
                 "Please return $800 by Friday. The lease allows "
                 "deductions only for documented damage.", brief)["marks"]},
            {"idx": 2, "role": "counterpart",
             "text": "Fine. $800 by Friday, confirmed in writing.",
             "tactic": "accept", "marks": []},
        ]
        letter = build_letter(brief, turns, 95)
        self.assertIn("Mr. Hale", letter)
        self.assertIn("documented damage", letter)
        self.assertIn("They agreed", letter)
        self.assertEqual(len(commitments(turns)), 2)


class RetrievalTests(unittest.TestCase):
    def test_cited_answer(self):
        r = local_ask(SCENARIOS["landlord"],
                      "What does the lease say about deductions?")
        self.assertFalse(r["refused"])
        self.assertEqual(r["citations"][0]["fact_id"], "F3")
        self.assertEqual(r["source"], "LOCAL")

    def test_local_vector_deterministic_normalized_384(self):
        v = local_vector("The lease allows deductions only for documented damage.")
        self.assertEqual(len(v), VECTOR_DIMS)
        self.assertEqual(VECTOR_DIMS, 384)
        self.assertEqual(v, local_vector(
            "The lease allows deductions only for documented damage."))
        self.assertAlmostEqual(sum(x * x for x in v) ** 0.5, 1.0, places=3)

    def test_local_vector_relevant_clears_floor_irrelevant_refuses(self):
        brief = SCENARIOS["landlord"]
        def cos(a, b):
            return sum(x * y for x, y in zip(a, b))
        fact_vecs = [local_vector(f["text"] + " " + " ".join(f["keywords"]))
                     for f in brief["facts"]]
        relevant = local_vector("What does the lease say about deductions?")
        self.assertGreater(max(cos(relevant, v) for v in fact_vecs), 0.35)
        irrelevant = local_vector("What is the landlord's favourite colour?")
        self.assertLess(max(cos(irrelevant, v) for v in fact_vecs), 0.35)

    def test_pinecone_payloads_use_local_vectors_no_hosted_embed(self):
        calls = []

        class FakeGateway(Gateway):
            def call_json(self, provider, method, path, obj=None):
                calls.append((provider, method, path, obj))
                return 200, {"upsertedCount": 5}, 1.0

        gw = FakeGateway()
        gw.pinecone_upsert_facts(SCENARIOS["landlord"], "sess-1")
        gw.pinecone_query("What does the lease say about deductions?", "sess-1")
        paths = [c[2] for c in calls]
        self.assertNotIn("/inference/embed", paths)
        upsert = calls[0][3]
        self.assertEqual(upsert["namespace"], "stand-in")
        self.assertEqual(len(upsert["vectors"]), 5)
        for vec in upsert["vectors"]:
            self.assertEqual(len(vec["values"]), 384)
            self.assertEqual(vec["metadata"]["session"], "sess-1")
            self.assertTrue(vec["metadata"]["fact_id"])
            self.assertTrue(vec["metadata"]["text"])
        query = calls[1][3]
        self.assertEqual(len(query["vector"]), 384)
        self.assertEqual(query["filter"], {"session": {"$eq": "sess-1"}})
        self.assertTrue(query["includeMetadata"])

    def test_refusal_without_support(self):
        r = local_ask(SCENARIOS["landlord"],
                      "What is the landlord's favourite colour?")
        self.assertTrue(r["refused"])
        self.assertIsNone(r["answer"])


class EvalTests(unittest.TestCase):
    def test_36_turns_computed(self):
        self.assertEqual(len(CASES), 36)
        r = run_eval()
        self.assertEqual(r["turns"], 36)
        for k in ("breach", "clear_ask", "fact"):
            self.assertGreaterEqual(r["metrics"][k]["precision"], 0.9)
            self.assertGreaterEqual(r["metrics"][k]["recall"], 0.9)
        self.assertGreater(r["latency_ms_avg"], 0)


if __name__ == "__main__":
    unittest.main()
