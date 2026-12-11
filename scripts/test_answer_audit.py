#!/usr/bin/env python3
"""Unit tests for scripts/answer_audit.py."""

import contextlib
import io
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
            visual={"kind": "table", "header": ["a"], "rows": [["1"]]},
        )
    )
    (content / "lessons" / "les-a.json").write_text(json.dumps({"id": "les-a", "practice": practice}))
    practice_b = [_p(f"les-b-p{i:02d}", {"type": "choice_visual", "options": ["x", "y"], "correct": 0}) for i in range(10)]
    (content / "lessons" / "les-b.json").write_text(json.dumps({"id": "les-b", "practice": practice_b}))
    return content


def _run_cli(argv):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = aa.main(argv)
    return code, out.getvalue(), err.getvalue()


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

    def test_blind_view_rejects_forbidden_key_inside_visual(self):
        prob = _p("v", {"type": "number", "value": 1}, visual={"kind": "table", "header": [], "rows": [], "correct": "x"})
        with self.assertRaisesRegex(ValueError, r"^v: forbidden key 'correct' inside visual/options$"):
            aa.blind_view(prob)

    def test_blind_view_rejects_forbidden_key_inside_choice_visual_options(self):
        options = [{"kind": "shape", "value": 3}, {"kind": "shape"}]
        prob = _p("cv", {"type": "choice_visual", "options": options, "correct": 0})
        with self.assertRaisesRegex(ValueError, r"^cv: forbidden key 'value' inside visual/options$"):
            aa.blind_view(prob)

    def test_extract_fails_loudly_on_forbidden_key_inside_visual(self):
        f = self.content / "lessons" / "les-b.json"
        data = json.loads(f.read_text())
        data["practice"][0]["visual"] = {"kind": "table", "rows": [], "accept": ["x"]}
        f.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, "les-b-p00: forbidden key 'accept'"):
            aa.extract(self.content, self.root / "audit", self.root / "keys" / "keys.json")

    def test_batches_cover_every_id_once_and_respect_size(self):
        batches = aa.make_batches(aa.select_problems(self.content), max_size=20)
        seen = [p["id"] for b in batches.values() for p in b]
        self.assertEqual(len(seen), len(set(seen)))
        self.assertEqual(len(seen), 28)
        self.assertIn("tantangan-x", batches)
        for bid, items in batches.items():
            if bid.startswith("d3-"):
                self.assertLessEqual(len(items), 20)

    def test_lesson_with_more_than_max_size_is_split(self):
        practice = [_p(f"les-c-p{i:02d}", {"type": "number", "value": i}) for i in range(45)]
        (self.content / "lessons" / "les-c.json").write_text(json.dumps({"id": "les-c", "practice": practice}))
        batches = aa.make_batches(aa.select_problems(self.content), max_size=20)
        packs = {bid: [p["id"] for p in items] for bid, items in batches.items() if bid.startswith("d3-")}
        self.assertTrue(all(len(ids) <= 20 for ids in packs.values()), {b: len(i) for b, i in packs.items()})
        c_ids = [pid for ids in packs.values() for pid in ids if pid.startswith("les-c-")]
        self.assertEqual(c_ids, [f"les-c-p{i:02d}" for i in range(45)])
        c_packs = [bid for bid, ids in packs.items() if any(pid.startswith("les-c-") for pid in ids)]
        self.assertEqual(len(c_packs), 3)

    def test_extract_writes_blind_batches_and_keys(self):
        out = self.root / "audit"
        keys_path = self.root / "audit-keys" / "keys.json"
        summary = aa.extract(self.content, out, keys_path)
        self.assertEqual(summary["problems"], 28)
        for f in (out / "batches").glob("*.json"):
            data = json.loads(f.read_text())
            self.assertFalse(set(_all_keys(data)) & aa.FORBIDDEN_KEYS, f.name)
        self.assertFalse((out / "keys.json").exists())
        self.assertEqual(sorted(p.name for p in out.iterdir()), ["batches"])
        keys = json.loads(keys_path.read_text())
        self.assertEqual(keys["tantangan-x-p01"]["answer"], {"type": "choice", "options": ["a", "b"], "correct": 1})
        self.assertEqual(keys["tantangan-x-p01"]["file"], "content/challenges/tantangan-x.json")
        self.assertEqual(keys["les-a-p03"]["explanation"], "because")

    def test_extract_removes_stale_batches(self):
        out = self.root / "audit"
        (out / "batches").mkdir(parents=True)
        stale = out / "batches" / "d3-99.json"
        stale.write_text("[]")
        aa.extract(self.content, out, self.root / "audit-keys" / "keys.json")
        self.assertFalse(stale.exists())
        self.assertTrue((out / "batches" / "tantangan-x.json").exists())

    def test_extract_cli(self):
        out = self.root / "audit"
        keys_path = self.root / "audit-keys" / "keys.json"
        code, stdout, stderr = _run_cli(
            ["extract", "--content", str(self.content), "--out", str(out), "--keys", str(keys_path)]
        )
        self.assertEqual(code, 0, stderr)
        self.assertEqual(stderr, "")
        self.assertEqual(json.loads(stdout)["problems"], 28)
        self.assertTrue(keys_path.exists())
        self.assertTrue((out / "batches" / "tantangan-x.json").exists())

    def test_extract_cli_reports_invalid_content_json(self):
        bad = self.content / "lessons" / "les-a.json"
        bad.write_text("{not json")
        code, stdout, stderr = _run_cli(
            ["extract", "--content", str(self.content), "--out", str(self.root / "audit"),
             "--keys", str(self.root / "k" / "keys.json")]
        )
        self.assertEqual(code, 1)
        self.assertEqual(stdout, "")
        self.assertTrue(stderr.startswith(f"{bad}: invalid JSON"), stderr)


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

    def test_fraction_accepts_int_equal_to_key_value(self):
        whole = {"type": "fraction", "numerator": 3, "denominator": 1}
        self.assertTrue(aa.answers_match(whole, 3))
        self.assertTrue(aa.answers_match({"type": "fraction", "numerator": 6, "denominator": 2}, 3))
        self.assertFalse(aa.answers_match(whole, 4))
        self.assertFalse(aa.answers_match({"type": "fraction", "numerator": 1, "denominator": 2}, 0))
        self.assertFalse(aa.answers_match(whole, True))

    def test_text(self):
        key = {"type": "text", "accept": ["Persegi", "bujur sangkar"]}
        self.assertTrue(aa.answers_match(key, "persegi"))
        self.assertTrue(aa.answers_match(key, "  PERSEGI "))
        self.assertTrue(aa.answers_match(key, "Bujur Sangkar"))
        self.assertFalse(aa.answers_match(key, "segitiga"))
        self.assertFalse(aa.answers_match(key, 4))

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
            {"total": 3, "all_agree": 1, "some_disagree": 1, "all_disagree": 1, "missing": 1},
        )

    def test_compare_counts_some_disagree_with_three_solvers(self):
        sols = {
            "s1": {pid: self._entry(pid, a) for pid, a in (("a", 5), ("b", 0), ("c", 7))},
            "s2": {pid: self._entry(pid, a) for pid, a in (("a", 4), ("b", 0), ("c", 7))},
            "s3": {pid: self._entry(pid, a) for pid, a in (("a", 4), ("b", 0), ("c", 7))},
        }
        summary = aa.compare(self.KEYS, sols)["summary"]
        self.assertEqual(summary["some_disagree"], 1)
        self.assertNotIn("one_disagrees", summary)

    def test_compare_rejects_too_few_solvers(self):
        with self.assertRaisesRegex(ValueError, "0 solver"):
            aa.compare(self.KEYS, {})
        with self.assertRaisesRegex(ValueError, "1 solver"):
            aa.compare(self.KEYS, {"only": {"a": self._entry("a", 5)}})
        result = aa.compare(self.KEYS, {"only": {"a": self._entry("a", 5)}}, min_solvers=1)
        self.assertEqual(result["summary"]["total"], 3)

    def _audit(self, root: Path, solvers=("sonnet", "opus")):
        audit = root / "audit"
        keys_path = root / "audit-keys" / "keys.json"
        keys_path.parent.mkdir(parents=True)
        keys_path.write_text(json.dumps(self.KEYS))
        (audit / "solutions").mkdir(parents=True)
        for solver in solvers:
            sdir = audit / "solutions" / solver
            sdir.mkdir()
            (sdir / "x.json").write_text(json.dumps([self._entry("a", 5), self._entry("b", 0), self._entry("c", 7)]))
        return audit, keys_path

    def test_cli_fails_with_no_solvers(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d), solvers=())
            code, stdout, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(keys_path)])
            self.assertEqual(code, 1)
            self.assertEqual(stdout, "")
            self.assertIn(str(audit / "solutions"), stderr)
            self.assertIn("0 solver", stderr)
            self.assertFalse((audit / "mismatches.json").exists())

    def test_cli_min_solvers_option(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d), solvers=("solo",))
            code, _, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(keys_path)])
            self.assertEqual(code, 1)
            self.assertIn("1 solver", stderr)
            code, _, stderr = _run_cli(
                ["compare", "--audit", str(audit), "--keys", str(keys_path), "--min-solvers", "1"]
            )
            self.assertEqual(code, 0, stderr)

    def test_load_solutions_rejects_object_file(self):
        with tempfile.TemporaryDirectory() as d:
            audit, _ = self._audit(Path(d))
            bad = audit / "solutions" / "opus" / "x.json"
            bad.write_text(json.dumps({"a": 5}))
            with self.assertRaisesRegex(ValueError, f"^{bad}: "):
                aa.load_solutions(audit / "solutions")

    def test_load_solutions_rejects_entry_without_id(self):
        with tempfile.TemporaryDirectory() as d:
            audit, _ = self._audit(Path(d))
            bad = audit / "solutions" / "opus" / "x.json"
            bad.write_text(json.dumps([{"answer": 5}]))
            with self.assertRaisesRegex(ValueError, f"^{bad}: "):
                aa.load_solutions(audit / "solutions")
            bad.write_text(json.dumps([5]))
            with self.assertRaisesRegex(ValueError, f"^{bad}: "):
                aa.load_solutions(audit / "solutions")

    def test_cli_reports_malformed_solver_file(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d))
            bad = audit / "solutions" / "opus" / "x.json"
            bad.write_text(json.dumps({"a": 5}))
            code, stdout, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(keys_path)])
            self.assertEqual(code, 1)
            self.assertEqual(stdout, "")
            self.assertTrue(stderr.startswith(f"{bad}: "), stderr)
            self.assertNotIn("Traceback", stderr)

    def test_cli_reports_invalid_json_solver_file(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d))
            bad = audit / "solutions" / "opus" / "x.json"
            bad.write_text("[{")
            code, _, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(keys_path)])
            self.assertEqual(code, 1)
            self.assertTrue(stderr.startswith(f"{bad}: invalid JSON"), stderr)

    def test_cli_reports_missing_keys_file(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d))
            missing = Path(d) / "nope" / "keys.json"
            code, stdout, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(missing)])
            self.assertEqual(code, 1)
            self.assertEqual(stdout, "")
            self.assertEqual(stderr.strip(), f"{missing}: file not found")

    def test_cli_reports_missing_audit_dir(self):
        with tempfile.TemporaryDirectory() as d:
            _, keys_path = self._audit(Path(d))
            missing = Path(d) / "no-audit"
            code, _, stderr = _run_cli(["compare", "--audit", str(missing), "--keys", str(keys_path)])
            self.assertEqual(code, 1)
            self.assertEqual(stderr.strip(), f"{missing / 'solutions'}: directory not found")

    def test_load_solutions_and_cli(self):
        with tempfile.TemporaryDirectory() as d:
            audit, keys_path = self._audit(Path(d))
            loaded = aa.load_solutions(audit / "solutions")
            self.assertEqual(sorted(loaded), ["opus", "sonnet"])
            self.assertEqual(loaded["opus"]["c"]["answer"], 7)
            code, stdout, stderr = _run_cli(["compare", "--audit", str(audit), "--keys", str(keys_path)])
            self.assertEqual(code, 0, stderr)
            self.assertEqual(stderr, "")
            self.assertEqual(json.loads(stdout)["all_agree"], 3)
            out = json.loads((audit / "mismatches.json").read_text())
            self.assertEqual(out["mismatches"], [])
            self.assertEqual(out["summary"]["all_agree"], 3)


if __name__ == "__main__":
    unittest.main()
