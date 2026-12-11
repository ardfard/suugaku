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


if __name__ == "__main__":
    unittest.main()
