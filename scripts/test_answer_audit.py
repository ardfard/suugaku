#!/usr/bin/env python3
"""Unit tests for scripts/answer_audit.py."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = str(Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

import answer_audit as aa


def _p(pid, answer, difficulty=3, visual=None):
    return {
        "id": pid,
        "prompt": f"prompt {pid}",
        "visual": visual,
        "answer": answer,
        "hints": ["hint"],
        "explanation": "because",
        "difficulty": difficulty,
    }


def _write_fixture(root: Path) -> Path:
    content = root / "content"
    (content / "challenges").mkdir(parents=True)
    (content / "lessons").mkdir(parents=True)
    challenge = {
        "id": "tantangan-x",
        "problems": [
            _p("tantangan-x-p01", {"type": "choice", "options": ["a", "b"], "correct": 1}, difficulty=1),
            _p("tantangan-x-p02", {"type": "number", "value": 12, "unit": "cm"}, difficulty=2),
        ],
    }
    (content / "challenges" / "tantangan-x.json").write_text(json.dumps(challenge))
    practice = [_p(f"les-a-p{i:02d}", {"type": "number", "value": i}, difficulty=3) for i in range(15)]
    practice.append(_p("les-a-easy", {"type": "number", "value": 1}, difficulty=2))
    practice.append(
        _p(
            "les-a-frac",
            {"type": "fraction", "numerator": 1, "denominator": 2},
            visual={"kind": "table", "header": ["a"], "rows": [["1"]], "correct": "leak"},
        )
    )
    (content / "lessons" / "les-a.json").write_text(json.dumps({"id": "les-a", "practice": practice}))
    practice_b = [_p(f"les-b-p{i:02d}", {"type": "choice_visual", "options": ["x", "y"], "correct": 0}) for i in range(10)]
    (content / "lessons" / "les-b.json").write_text(json.dumps({"id": "les-b", "practice": practice_b}))
    return content


def _all_keys(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield k
            yield from _all_keys(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _all_keys(v)


class TestExtract(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.content = _write_fixture(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def test_select_challenges_and_only_d3_practice(self):
        ids = [s["problem"]["id"] for s in aa.select_problems(self.content)]
        self.assertIn("tantangan-x-p01", ids)
        self.assertIn("tantangan-x-p02", ids)
        self.assertIn("les-a-frac", ids)
        self.assertNotIn("les-a-easy", ids)
        self.assertEqual(len(ids), 2 + 16 + 10)
        self.assertEqual(ids, sorted(ids))

    def test_blind_view_strips_answer_material(self):
        view = aa.blind_view(_p("q", {"type": "choice", "options": ["a", "b"], "correct": 1}))
        self.assertEqual(view, {"id": "q", "prompt": "prompt q", "visual": None, "answer_type": "choice", "options": ["a", "b"]})
        num = aa.blind_view(_p("n", {"type": "number", "value": 3, "unit": "m"}))
        self.assertEqual(num["unit"], "m")
        self.assertNotIn("value", num)

    def test_blind_view_strips_forbidden_keys_inside_visual(self):
        prob = _p("v", {"type": "number", "value": 1}, visual={"kind": "table", "header": [], "rows": [], "correct": "x"})
        self.assertFalse(set(_all_keys(aa.blind_view(prob))) & aa.FORBIDDEN_KEYS)

    def test_batches_cover_every_id_once_and_respect_size(self):
        batches = aa.make_batches(aa.select_problems(self.content), max_size=20)
        seen = [p["id"] for b in batches.values() for p in b]
        self.assertEqual(len(seen), len(set(seen)))
        self.assertEqual(len(seen), 28)
        self.assertIn("tantangan-x", batches)
        for bid, items in batches.items():
            if bid.startswith("d3-"):
                self.assertLessEqual(len(items), 20)

    def test_extract_writes_blind_batches_and_keys(self):
        out = self.root / "audit"
        summary = aa.extract(self.content, out)
        self.assertEqual(summary["problems"], 28)
        for f in (out / "batches").glob("*.json"):
            data = json.loads(f.read_text())
            self.assertFalse(set(_all_keys(data)) & aa.FORBIDDEN_KEYS, f.name)
        keys = json.loads((out / "keys.json").read_text())
        self.assertEqual(keys["tantangan-x-p01"]["answer"], {"type": "choice", "options": ["a", "b"], "correct": 1})
        self.assertEqual(keys["tantangan-x-p01"]["file"], "content/challenges/tantangan-x.json")
        self.assertEqual(keys["les-a-p03"]["explanation"], "because")


class TestAnswersMatch(unittest.TestCase):
    def test_choice(self):
        key = {"type": "choice", "options": ["a", "b", "c"], "correct": 2}
        self.assertTrue(aa.answers_match(key, 2))
        self.assertFalse(aa.answers_match(key, 1))
        self.assertFalse(aa.answers_match(key, "2"))
        self.assertFalse(aa.answers_match({"type": "choice_visual", "options": ["a", "b"], "correct": 1}, True))
        self.assertTrue(aa.answers_match({"type": "choice_visual", "options": ["a", "b"], "correct": 1}, 1))

    def test_number(self):
        key = {"type": "number", "value": 12, "unit": "cm"}
        self.assertTrue(aa.answers_match(key, 12))
        self.assertTrue(aa.answers_match(key, 12.0))
        self.assertFalse(aa.answers_match(key, 13))
        self.assertFalse(aa.answers_match(key, "12"))
        self.assertTrue(aa.answers_match({"type": "number", "value": 4.8}, 4.8))

    def test_fraction(self):
        key = {"type": "fraction", "numerator": 1, "denominator": 2}
        self.assertTrue(aa.answers_match(key, [1, 2]))
        self.assertTrue(aa.answers_match(key, [2, 4]))
        self.assertFalse(aa.answers_match(key, [1, 3]))
        self.assertFalse(aa.answers_match(key, [1, 0]))
        self.assertFalse(aa.answers_match(key, 0.5))

    def test_null(self):
        self.assertFalse(aa.answers_match({"type": "number", "value": 1}, None))


class TestCompare(unittest.TestCase):
    KEYS = {
        "a": {"file": "content/challenges/x.json", "answer": {"type": "number", "value": 5}},
        "b": {"file": "content/challenges/x.json", "answer": {"type": "choice", "options": ["p", "q"], "correct": 0}},
        "c": {"file": "content/lessons/y.json", "answer": {"type": "number", "value": 7}},
    }

    def _entry(self, pid, ans):
        return {"id": pid, "answer": ans, "confidence": "high", "working": "w"}

    def test_compare_flags_any_disagreement_and_missing(self):
        sols = {
            "sonnet": {"a": self._entry("a", 5), "b": self._entry("b", 1), "c": self._entry("c", 7)},
            "opus": {"a": self._entry("a", 5), "b": self._entry("b", 1)},
        }
        result = aa.compare(self.KEYS, sols)
        ids = [m["id"] for m in result["mismatches"]]
        self.assertEqual(ids, ["b", "c"])
        b = result["mismatches"][0]
        self.assertEqual(b["disagree"], ["opus", "sonnet"])
        self.assertEqual(b["key"], self.KEYS["b"]["answer"])
        c = result["mismatches"][1]
        self.assertIsNone(c["solutions"]["opus"])
        self.assertEqual(c["disagree"], ["opus"])
        self.assertEqual(
            result["summary"],
            {"total": 3, "all_agree": 1, "one_disagrees": 1, "all_disagree": 1, "missing": 1},
        )

    def test_load_solutions_and_cli(self):
        with tempfile.TemporaryDirectory() as d:
            audit = Path(d)
            (audit / "keys.json").write_text(json.dumps(self.KEYS))
            for solver in ("sonnet", "opus"):
                sdir = audit / "solutions" / solver
                sdir.mkdir(parents=True)
                (sdir / "x.json").write_text(json.dumps([self._entry("a", 5), self._entry("b", 0), self._entry("c", 7)]))
            loaded = aa.load_solutions(audit / "solutions")
            self.assertEqual(sorted(loaded), ["opus", "sonnet"])
            self.assertEqual(loaded["opus"]["c"]["answer"], 7)
            self.assertEqual(aa.main(["compare", "--audit", str(audit)]), 0)
            out = json.loads((audit / "mismatches.json").read_text())
            self.assertEqual(out["mismatches"], [])
            self.assertEqual(out["summary"]["all_agree"], 3)


if __name__ == "__main__":
    unittest.main()
