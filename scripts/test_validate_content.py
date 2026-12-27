#!/usr/bin/env python3
"""Unit tests for spoiler detection and choice-option guideline checks in validate_content.py."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = str(Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

import validate_content as vc


class TestAnswerSpoilerTokens(unittest.TestCase):
    def test_number_variants(self):
        self.assertEqual(vc.answer_spoiler_tokens({"type": "number", "value": 6}), ["6"])
        self.assertEqual(vc.answer_spoiler_tokens({"type": "number", "value": 4.0}), ["4"])
        self.assertEqual(vc.answer_spoiler_tokens({"type": "number", "value": 4.8}), ["4.8", "4,8"])
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "number", "value": 10000}),
            ["10000", "10.000"],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "number", "value": 1000.0}),
            ["1000", "1.000"],
        )

    def test_choice_fraction_text_and_visual(self):
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "choice", "options": ["A", "B", "C"], "correct": 1}),
            ["B"],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "choice", "options": ["🔴", "🟡", "🟢"], "correct": 0}),
            ["🔴"],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "choice", "options": ["A", "B"], "correct": 5}),
            [],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "fraction", "numerator": 1, "denominator": 4}),
            ["1/4", r"\frac{1}{4}"],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "fraction", "numerator": 1, "denominator": 0}),
            [],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "text", "accept": ["AHA", "aha"]}),
            ["AHA", "aha"],
        )
        self.assertEqual(
            vc.answer_spoiler_tokens({"type": "choice_visual", "options": [], "correct": 0}),
            [],
        )


class TestCheckHintSpoilers(unittest.TestCase):
    def _run(self, answer, hints):
        ctx = vc.Ctx()
        vc.check_hint_spoilers(ctx, "p.hints", answer, hints)
        return ctx.warnings

    def test_positive_spoilers_warn(self):
        cases = [
            ({"type": "number", "value": 3}, ["9 gambar = 3 kali inti."]),
            ({"type": "number", "value": 3}, ["9 gambar =3."]),
            ({"type": "number", "value": 60}, ["Puluhan 6 = 60."]),
            ({"type": "number", "value": 6}, ["18 gambar = 6 putaran."]),
            ({"type": "number", "value": 6}, ["Jadi, 6."]),
            ({"type": "number", "value": 6}, ["Jadi,6."]),
            ({"type": "number", "value": 7}, ["Jawabannya: $7$."]),
            ({"type": "number", "value": 4}, ["Sama dengan 4."]),
            ({"type": "number", "value": 1000}, ["Uangnya jadi 1.000 rupiah."]),
            ({"type": "number", "value": 4.8}, ["Hasilnya 4,8 cm."]),
            ({"type": "choice", "options": ["Kamis", "Jumat", "Sabtu"], "correct": 2}, ["Jadi Sabtu."]),
            ({"type": "choice", "options": ["A", "B", "C"], "correct": 0}, ["Hasilnya adalah A."]),
            ({"type": "choice", "options": ["🔴", "🟡", "🟢"], "correct": 0}, ["Jawabannya 🔴."]),
            ({"type": "choice", "options": ["🔴", "🟡", "🟢"], "correct": 0}, ["Jadi, 🔴."]),
            ({"type": "fraction", "numerator": 1, "denominator": 4}, ["Hasilnya 1/4."]),
            ({"type": "fraction", "numerator": 1, "denominator": 4}, [r"Sama dengan $\frac{1}{4}$."]),
            ({"type": "text", "accept": ["AHA"]}, ["Jawabannya: AHA."]),
        ]
        for answer, hints in cases:
            with self.subTest(answer=answer, hints=hints):
                warnings = self._run(answer, hints)
                self.assertEqual(len(warnings), 1, f"Expected 1 warning, got {warnings}")

    def test_negative_cases_do_not_warn(self):
        cases = [
            ({"type": "number", "value": 6}, ["Puluhan 6 = 60."]),
            ({"type": "number", "value": 6}, ["Panjangnya = 6,5 cm."]),
            ({"type": "number", "value": 6}, ["Panjangnya = 6.5 cm."]),
            ({"type": "number", "value": 6}, ["Harganya = 6.000 rupiah."]),
            ({"type": "number", "value": 6}, ["Pecahannya = 6/7."]),
            ({"type": "number", "value": 1}, ["1 liter = 1.000 ml."]),
            ({"type": "number", "value": 3}, ["Nilai x <= 3."]),
            ({"type": "number", "value": 3}, ["Nilai x >= 3."]),
            ({"type": "number", "value": 3}, ["Nilai x != 3."]),
            ({"type": "number", "value": 3}, ["Suhunya = -3 derajat."]),
            ({"type": "number", "value": 6}, ["Bilangan itu dibulatkan menjadi 6."]),
            ({"type": "number", "value": 6}, ["Jadi, coba kalikan dengan 60."]),
            ({"type": "choice", "options": ["Genap", "Ganjil"], "correct": 0}, ["Dua ganjil pertama menjadi genap."]),
            ({"type": "choice", "options": ["A", "B", "C"], "correct": 0}, ["Jadi Andi paling tua."]),
            ({"type": "fraction", "numerator": 1, "denominator": 2}, ["Hasilnya 1/20."]),
        ]
        for answer, hints in cases:
            with self.subTest(answer=answer, hints=hints):
                warnings = self._run(answer, hints)
                self.assertEqual(warnings, [], f"Unexpected warning: {warnings}")


class TestChoiceOptionsGuideline(unittest.TestCase):
    def test_three_or_more_options_clean(self):
        ctx = vc.Ctx()
        vc.check_answer(ctx, "p.answer", {"type": "choice", "options": ["10", "20", "30"], "correct": 0})
        self.assertEqual(ctx.errors, [])
        self.assertEqual(ctx.warnings, [])

    def test_two_option_non_binary_warns(self):
        ctx = vc.Ctx()
        vc.check_answer(
            ctx,
            "p.answer",
            {"type": "choice", "options": ["10", "20"], "correct": 0},
            pid="custom-new-p01",
        )
        self.assertEqual(ctx.errors, [])
        self.assertEqual(len(ctx.warnings), 1)
        self.assertIn("only 2 choice options", ctx.warnings[0])

    def test_two_option_binary_polar_exempt(self):
        for opts in (["Ya", "Tidak"], ["Genap", "Ganjil"], ["Bisa", "Tidak bisa"], ["Kiri", "Kanan"]):
            with self.subTest(opts=opts):
                ctx = vc.Ctx()
                vc.check_answer(
                    ctx,
                    "p.answer",
                    {"type": "choice", "options": opts, "correct": 0},
                    pid="new-binary-p01",
                )
                self.assertEqual(ctx.errors, [])
                self.assertEqual(ctx.warnings, [])

    def test_two_option_allowlist_exempt(self):
        ctx = vc.Ctx()
        vc.check_answer(
            ctx,
            "p.answer",
            {"type": "choice", "options": ["⚽", "🏀"], "correct": 0},
            pid="timbangan-p01",
        )
        self.assertEqual(ctx.errors, [])
        self.assertEqual(ctx.warnings, [])

    def test_choice_visual_guideline_and_allowlist(self):
        vis_opts = [{"kind": "dots", "groups": [2]}, {"kind": "dots", "groups": [3]}]

        ctx = vc.Ctx()
        vc.check_answer(
            ctx,
            "p.answer",
            {"type": "choice_visual", "options": vis_opts, "correct": 0},
            pid="new-visual-p01",
        )
        self.assertEqual(ctx.errors, [])
        self.assertEqual(len(ctx.warnings), 1)
        self.assertIn("only 2 visual choice options", ctx.warnings[0])

        ctx_ok = vc.Ctx()
        vc.check_answer(
            ctx_ok,
            "p.answer",
            {"type": "choice_visual", "options": vis_opts, "correct": 0},
            pid="uang-rupiah-c2",
        )
        self.assertEqual(ctx_ok.errors, [])
        self.assertEqual(ctx_ok.warnings, [])


class TestDiscussionPrompt(unittest.TestCase):
    def test_valid_and_none_pass(self):
        for val in (None, "Minta anak menjelaskan kenapa 🍎 = 4, lalu buat teka-teki buah sendiri."):
            ctx = vc.Ctx()
            vc.check_discussion_prompt(ctx, "l.discussion_prompt", val)
            self.assertEqual(ctx.errors, [])

    def test_blank_and_non_string_fail(self):
        for val in ("", "   ", 42):
            with self.subTest(val=val):
                ctx = vc.Ctx()
                vc.check_discussion_prompt(ctx, "l.discussion_prompt", val)
                self.assertEqual(len(ctx.errors), 1)
                self.assertIn("non-empty string", ctx.errors[0])

    def test_unbalanced_katex_fails(self):
        ctx = vc.Ctx()
        vc.check_discussion_prompt(ctx, "l.discussion_prompt", "Tanya kenapa $x = 4.")
        self.assertEqual(len(ctx.errors), 1)
        self.assertIn("unbalanced", ctx.errors[0])

    def test_too_long_fails(self):
        ctx = vc.Ctx()
        vc.check_discussion_prompt(
            ctx,
            "l.discussion_prompt",
            "a" * (vc.MAX_DISCUSSION_PROMPT_CHARS + 1),
        )
        self.assertEqual(len(ctx.errors), 1)
        self.assertIn(f"at most {vc.MAX_DISCUSSION_PROMPT_CHARS}", ctx.errors[0])


class TestSimulasiValidation(unittest.TestCase):
    def _base_ctx(self):
        ctx = vc.Ctx()
        ctx.problem_ids = {
            "p-one": "lessons/a.json",
            "p-two": "lessons/b.json",
            "p-three": "challenges/c.json",
        }
        ctx.problem_levels = {
            "p-one": 1,
            "p-two": 2,
            "p-three": 2,
        }
        return ctx

    def _valid_sim(self):
        return {
            "id": "sim-test-1",
            "title": "Simulasi Uji",
            "description": "Deskripsi simulasi.",
            "levels": [1, 2],
            "time_limit_minutes": None,
            "sections": [
                {"title": "Bagian 3 Poin", "points": 3, "problem_ids": ["p-one"]},
                {"title": "Bagian 4 Poin", "points": 4, "problem_ids": ["p-two", "p-three"]},
            ],
        }

    def test_valid_simulasi_passes(self):
        ctx = self._base_ctx()
        vc.check_simulasi(ctx, "simulasi/sim-test-1.json", "sim-test-1", self._valid_sim(), {"tantangan-a"})
        self.assertEqual(ctx.errors, [])
        self.assertEqual(ctx.stats["simulasi"], 1)

    def test_unknown_and_duplicate_problem_ids_fail(self):
        ctx = self._base_ctx()
        sim = self._valid_sim()
        sim["sections"][0]["problem_ids"] = ["p-one", "missing-id"]
        sim["sections"][1]["problem_ids"] = ["p-one"]
        vc.check_simulasi(ctx, "simulasi/sim-test-1.json", "sim-test-1", sim, set())
        self.assertTrue(any("unknown problem id 'missing-id'" in e for e in ctx.errors), ctx.errors)
        self.assertTrue(any("duplicate problem id 'p-one'" in e for e in ctx.errors), ctx.errors)

    def test_challenge_id_collision_fails(self):
        ctx = self._base_ctx()
        sim = self._valid_sim()
        sim["id"] = "tantangan-a"
        vc.check_simulasi(ctx, "simulasi/tantangan-a.json", "tantangan-a", sim, {"tantangan-a"})
        self.assertTrue(any("collides with challenge" in e for e in ctx.errors), ctx.errors)

    def test_invalid_levels_points_and_time_limit_fail(self):
        ctx = self._base_ctx()
        sim = self._valid_sim()
        sim["levels"] = [2, 1]
        sim["time_limit_minutes"] = 0
        sim["sections"][0]["points"] = 0
        sim["sections"][1]["problem_ids"] = []
        vc.check_simulasi(ctx, "simulasi/sim-test-1.json", "sim-test-1", sim, set())
        self.assertTrue(any("sorted and unique" in e for e in ctx.errors), ctx.errors)
        self.assertTrue(any("time_limit_minutes" in e for e in ctx.errors), ctx.errors)
        self.assertTrue(any("points must be a positive integer" in e for e in ctx.errors), ctx.errors)
        self.assertTrue(any("problem_ids must be a non-empty list" in e for e in ctx.errors), ctx.errors)

    def test_problem_level_outside_simulasi_levels_warns(self):
        ctx = self._base_ctx()
        ctx.problem_levels["p-three"] = 4
        vc.check_simulasi(ctx, "simulasi/sim-test-1.json", "sim-test-1", self._valid_sim(), set())
        self.assertEqual(ctx.errors, [])
        self.assertEqual(len(ctx.warnings), 1)
        self.assertIn("level 4, outside simulasi levels [1, 2]", ctx.warnings[0])

    def test_orphan_challenge_file_collision_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "units").mkdir()
            (root / "lessons").mkdir()
            (root / "challenges").mkdir()
            (root / "simulasi").mkdir()
            (root / "curriculum.json").write_text(
                json.dumps({"domains": [], "units": []}),
                encoding="utf-8",
            )
            (root / "challenges" / "orphan-chal.json").write_text("{}", encoding="utf-8")
            (root / "simulasi" / "orphan-chal.json").write_text(
                json.dumps(
                    {
                        "id": "orphan-chal",
                        "title": "Simulasi Bentrok",
                        "description": "Bentrok dengan file tantangan yatim.",
                        "levels": [1],
                        "time_limit_minutes": None,
                        "sections": [{"title": "Bagian A", "points": 3, "problem_ids": ["p-missing"]}],
                    }
                ),
                encoding="utf-8",
            )
            ctx = vc.validate(root)
            self.assertTrue(
                any("collides with challenge 'orphan-chal'" in e for e in ctx.errors),
                ctx.errors,
            )


class TestProblemSkill(unittest.TestCase):
    def _validate_lesson(self, skill_value):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "units").mkdir()
            (root / "lessons").mkdir()
            (root / "challenges").mkdir()
            (root / "curriculum.json").write_text(
                json.dumps(
                    {
                        "domains": [
                            {
                                "id": "bilangan",
                                "title": "Bilangan",
                                "color": "coral",
                                "icon": "123",
                                "description": "Angka.",
                            }
                        ],
                        "units": ["bilangan-l1-test"],
                    }
                ),
                encoding="utf-8",
            )
            (root / "units" / "bilangan-l1-test.json").write_text(
                json.dumps(
                    {
                        "id": "bilangan-l1-test",
                        "domain": "bilangan",
                        "level": 1,
                        "title": "Test",
                        "description": "Unit uji.",
                        "competitions": [],
                        "lessons": ["contoh-uji"],
                        "challenges": [],
                    }
                ),
                encoding="utf-8",
            )
            prob = {
                "id": "contoh-uji-p01",
                "prompt": "1 + 1 = ?",
                "visual": None,
                "answer": {"type": "number", "value": 2},
                "hints": ["Hitung satu tambah satu."],
                "explanation": "1 + 1 = 2.",
                "difficulty": 1,
                "source": None,
                "skill": skill_value,
            }
            (root / "lessons" / "contoh-uji.json").write_text(
                json.dumps(
                    {
                        "id": "contoh-uji",
                        "unit": "bilangan-l1-test",
                        "title": "Contoh Uji",
                        "summary": "Ringkas.",
                        "skills": ["tambah-dasar", "hitung-cepat"],
                        "steps": [
                            {"type": "explain", "text": "Satu.", "visual": None},
                            {"type": "explain", "text": "Dua.", "visual": None},
                            {"type": "explain", "text": "Tiga.", "visual": None},
                        ],
                        "practice": [prob],
                    }
                ),
                encoding="utf-8",
            )
            return vc.validate(root)

    def test_valid_skill_passes(self):
        ctx = self._validate_lesson("tambah-dasar")
        self.assertEqual(ctx.errors, [])

    def test_null_skill_passes(self):
        ctx = self._validate_lesson(None)
        self.assertEqual(ctx.errors, [])

    def test_bad_slug_fails(self):
        ctx = self._validate_lesson("Bad Skill")
        self.assertTrue(any(".skill" in e and "lowercase slug" in e for e in ctx.errors), ctx.errors)

    def test_skill_not_in_lesson_skills_fails(self):
        ctx = self._validate_lesson("tidak-ada")
        self.assertTrue(
            any(".skill" in e and "not listed in lesson skills" in e for e in ctx.errors),
            ctx.errors,
        )


if __name__ == "__main__":
    unittest.main()
