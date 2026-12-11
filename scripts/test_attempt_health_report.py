#!/usr/bin/env python3
"""Unit and CLI tests for scripts/attempt_health_report.py."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import attempt_health_report as ahr


# Includes both all-attempts rows (overall/source/problem_source — with extra
# Leitner daily retries) AND first_exposure_* rows so tests verify that Q1
# difficulty tables are driven strictly by first-exposure rows.
#
# Lessons in first_exposure_*:
# - teka-teki-angka (L2, 0% visual): 12 first-exposure attempts across 2 profiles (>=10 -> ranked!)
# - pola-gambar-berulang (L1, ~91% visual): 10 first-exposure attempts across 2 profiles (>=10 -> ranked!)
# - mengurangi (L1, ~18% visual): 4 first-exposure attempts across 1 profile (<10 -> insufficient data!)
SAMPLE_CSV = """\
row_type,problem_id,lesson_id,unit_id,source,attempt_count,unique_profiles,first_try_count,first_try_rate,correct_count,correct_rate,total_hints,avg_hints,hint_used_count,hint_usage_rate,median_duration_ms,p90_duration_ms,first_attempt_at,last_attempt_at
overall,,,,,40,2,23,0.575,35,0.875,28,0.7,16,0.4,6200.0,16000.0,2026-11-28T01:00:00Z,2026-12-01T12:00:00Z
source,,,,practice,26,2,18,0.6923,24,0.9231,14,0.5385,9,0.3462,5500.0,14000.0,2026-11-28T01:00:00Z,2026-12-01T10:00:00Z
source,,,,daily,11,2,3,0.2727,9,0.8182,12,1.0909,6,0.5455,8000.0,17000.0,2026-11-29T02:00:00Z,2026-12-01T12:00:00Z
source,,,,challenge,3,1,2,0.6667,2,0.6667,2,0.6667,1,0.3333,9000.0,16000.0,2026-11-29T02:00:00Z,2026-12-01T11:00:00Z
first_exposure_overall,,,,,31,2,20,0.6452,27,0.871,18,0.5806,11,0.3548,5400.0,15000.0,2026-11-28T01:00:00Z,2026-12-01T11:30:00Z
first_exposure_lesson,,teka-teki-angka,bilangan-l2-ratusan,,12,2,5,0.4167,10,0.8333,13,1.0833,7,0.5833,11000.0,18000.0,2026-11-29T02:00:00Z,2026-12-01T09:00:00Z
first_exposure_lesson,,pola-gambar-berulang,pola-l1-pola-gambar,,10,2,9,0.9,10,1.0,1,0.1,1,0.1,3200.0,6000.0,2026-11-28T01:00:00Z,2026-12-01T08:00:00Z
first_exposure_lesson,,mengurangi,aljabar-l1-jumlah-kurang,,4,1,2,0.5,3,0.75,2,0.5,2,0.5,, ,2026-11-30T01:00:00Z,2026-12-01T09:30:00Z
first_exposure_problem,pola-gambar-berulang-p01,pola-gambar-berulang,pola-l1-pola-gambar,,6,2,6,1.0,6,1.0,0,0.0,0,0.0,3000.0,3500.0,2026-11-28T01:00:00Z,2026-12-01T07:00:00Z
first_exposure_problem,pola-gambar-berulang-p02,pola-gambar-berulang,pola-l1-pola-gambar,,4,2,3,0.75,4,1.0,1,0.25,1,0.25,4000.0,6000.0,2026-11-28T02:00:00Z,2026-12-01T08:00:00Z
first_exposure_problem,teka-teki-angka-p01,teka-teki-angka,bilangan-l2-ratusan,,7,2,2,0.2857,5,0.7143,9,1.2857,5,0.7143,10000.0,15000.0,2026-11-29T02:00:00Z,2026-12-01T08:30:00Z
first_exposure_problem,teka-teki-angka-p06,teka-teki-angka,bilangan-l2-ratusan,,5,2,3,0.6,5,1.0,4,0.8,2,0.4,12000.0,18000.0,2026-11-29T03:00:00Z,2026-12-01T09:00:00Z
first_exposure_problem,mengurangi-p01,mengurangi,aljabar-l1-jumlah-kurang,,4,1,2,0.5,3,0.75,2,0.5,2,0.5,,,2026-11-30T01:00:00Z,2026-12-01T09:30:00Z
first_exposure_problem,tantangan-pola-l1-p01,,pola-l1-pola-gambar,,3,1,2,0.6667,2,0.6667,2,0.6667,1,0.3333,9000.0,16000.0,2026-11-29T02:00:00Z,2026-12-01T11:00:00Z
first_exposure_problem,legacy-smp-deleted-p99,legacy-lesson,legacy-unit,,2,1,1,0.5,2,1.0,0,0.0,0,0.0,6000.0,7000.0,2026-11-30T03:00:00Z,2026-12-01T11:30:00Z
problem_source,pola-gambar-berulang-p01,pola-gambar-berulang,pola-l1-pola-gambar,practice,6,2,6,1.0,6,1.0,0,0.0,0,0.0,3000.0,3500.0,2026-11-28T01:00:00Z,2026-12-01T07:00:00Z
problem_source,pola-gambar-berulang-p01,pola-gambar-berulang,pola-l1-pola-gambar,daily,9,2,0,0.0,7,0.7778,10,1.1111,5,0.5556,9000.0,17000.0,2026-11-29T02:00:00Z,2026-12-01T12:00:00Z
"""


def _problem(pid, visual=False, difficulty=1):
    return {
        "id": pid,
        "prompt": f"Soal {pid}",
        "visual": {"kind": "ten_frame", "filled": 5, "total": 10} if visual else None,
        "answer": {"type": "number", "value": 1},
        "hints": ["Petunjuk."],
        "explanation": "Penjelasan.",
        "difficulty": difficulty,
    }


def write_fixture_content(root: Path) -> Path:
    """Write a small, fixed content tree matching SAMPLE_CSV's ids.

    Tests that assert on visual coverage or lesson counts use this instead of
    the live content/ tree, so content edits (e.g. adding visuals) can't break
    them. Coverage: teka-teki-angka 0/6, pola-gambar-berulang 10/11,
    mengurangi 2/11.
    """
    content = root / "content"
    for sub in ("units", "lessons", "challenges"):
        (content / sub).mkdir(parents=True)

    def dump(rel, obj):
        (content / rel).write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")

    dump("curriculum.json", {
        "domains": [
            {"id": "bilangan", "title": "Bilangan"},
            {"id": "aljabar", "title": "Aljabar"},
            {"id": "pola", "title": "Pola"},
        ],
        "units": ["bilangan-l2-ratusan", "aljabar-l1-jumlah-kurang", "pola-l1-pola-gambar"],
    })
    units = [
        ("bilangan-l2-ratusan", "bilangan", 2, ["teka-teki-angka"], []),
        ("aljabar-l1-jumlah-kurang", "aljabar", 1, ["mengurangi"], []),
        ("pola-l1-pola-gambar", "pola", 1, ["pola-gambar-berulang"], ["tantangan-pola-l1"]),
    ]
    for unit_id, domain, level, lessons, challenges in units:
        dump(f"units/{unit_id}.json", {
            "id": unit_id, "domain": domain, "level": level, "title": unit_id,
            "lessons": lessons, "challenges": challenges,
        })
    lessons = {
        "teka-teki-angka": (6, 0),
        "pola-gambar-berulang": (11, 10),
        "mengurangi": (11, 2),
    }
    for lesson_id, (total, visual) in lessons.items():
        dump(f"lessons/{lesson_id}.json", {
            "id": lesson_id, "title": lesson_id, "steps": [],
            "practice": [
                _problem(f"{lesson_id}-p{i:02d}", visual=i <= visual, difficulty=1 + (i - 1) % 3)
                for i in range(1, total + 1)
            ],
        })
    dump("challenges/tantangan-pola-l1.json", {
        "id": "tantangan-pola-l1", "title": "Tantangan Pola", "level": 1,
        "problems": [_problem("tantangan-pola-l1-p01", difficulty=3)],
    })
    return content


class FixtureContentMixin:
    """Loads write_fixture_content() into cls.content for the class."""

    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        cls.content = ahr.load_content_index(write_fixture_content(Path(cls._tmp.name)))

    @classmethod
    def tearDownClass(cls):
        cls._tmp.cleanup()


class TestWeightedMedian(unittest.TestCase):
    def test_unit_weights_match_standard_median(self):
        self.assertIsNone(ahr.weighted_median([]))
        self.assertEqual(ahr.weighted_median([(42.0, 1)]), 42.0)
        self.assertEqual(ahr.weighted_median([(30.0, 1), (10.0, 1), (20.0, 1)]), 20.0)
        self.assertEqual(
            ahr.weighted_median([(40.0, 1), (10.0, 1), (30.0, 1), (20.0, 1)]), 25.0
        )

    def test_skewed_weights(self):
        self.assertEqual(ahr.weighted_median([(1000.0, 9), (9000.0, 1)]), 1000.0)
        self.assertEqual(ahr.weighted_median([(1000.0, 5), (9000.0, 5)]), 5000.0)
        self.assertEqual(ahr.weighted_median([(1000.0, 0), (3000.0, 2)]), 3000.0)


class TestContentIndex(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.content = ahr.load_content_index(REPO_ROOT / "content")

    def test_loads_real_content_catalog(self):
        self.assertEqual(len(self.content.lessons), 77)
        self.assertEqual(len(self.content.problems), 1096)
        l12_lessons = [l for l in self.content.lessons.values() if l.level in (1, 2)]
        self.assertEqual(len(l12_lessons), 42)


class TestVisualDetection(FixtureContentMixin, unittest.TestCase):
    def test_visual_detection_includes_choice_visual(self):
        self.assertEqual(
            ahr.problem_has_visual({"visual": None, "answer": {"type": "number"}}),
            (False, None),
        )
        self.assertEqual(
            ahr.problem_has_visual(
                {"visual": {"kind": "ten_frame", "filled": 5, "total": 10}, "answer": {"type": "number"}}
            ),
            (True, "ten_frame"),
        )
        self.assertEqual(
            ahr.problem_has_visual(
                {"visual": None, "answer": {"type": "choice_visual", "options": []}}
            ),
            (True, "choice_visual"),
        )
        pola = self.content.lessons["pola-gambar-berulang"]
        self.assertGreaterEqual(pola.visual_coverage, 0.8)
        teka = self.content.lessons["teka-teki-angka"]
        self.assertEqual(teka.visual_problems, 0)
        self.assertEqual(teka.visual_coverage, 0.0)



class TestReportAggregation(FixtureContentMixin, unittest.TestCase):
    def test_first_exposure_drives_q1_and_min_lesson_threshold(self):
        rows = ahr.parse_health_rows(SAMPLE_CSV)
        report = ahr.build_report_data(
            rows,
            self.content,
            min_attempts=2,
            min_lesson_attempts=10,
            top_problems=10,
        )

        # Snapshot preserves all-attempts totals AND reports first-exposure summary.
        summary = report["summary"]
        self.assertEqual(summary["attempt_count"], 40)
        self.assertEqual(summary["difficulty_population"], "first_exposure")
        self.assertEqual(summary["mapped_problems_attempted"], 6)
        self.assertEqual(summary["unmapped_problems_attempted"], 1)
        self.assertEqual(summary["unmapped_attempts"], 2)
        self.assertEqual(report["unmapped_problem_ids"], ["legacy-smp-deleted-p99"])

        fe_summary = report["first_exposure_summary"]
        self.assertIsNotNone(fe_summary)
        self.assertEqual(fe_summary["attempt_count"], 31)
        self.assertAlmostEqual(fe_summary["first_try_rate"], 0.6452, places=4)

        # By level MUST reflect first_exposure_problem rows ONLY — NOT the 9 failed
        # daily retries on pola-gambar-berulang-p01 in problem_source!
        # L1 first exposures: 6 + 4 + 4 + 3 = 17 (first_try = 6 + 3 + 2 + 2 = 13 => 0.7647)
        # L2 first exposures: 7 + 5 = 12 (first_try = 2 + 3 = 5 => 0.4167)
        levels = {item["level"]: item for item in report["by_level"]}
        self.assertEqual(set(levels.keys()), {1, 2})
        self.assertEqual(levels[1]["attempt_count"], 17)
        self.assertAlmostEqual(levels[1]["first_try_rate"], 13 / 17, places=4)
        self.assertEqual(levels[2]["attempt_count"], 12)
        self.assertAlmostEqual(levels[2]["first_try_rate"], 5 / 12, places=4)

        # L1-L2 lesson ranking respects min_lesson_attempts=10:
        # - teka-teki-angka (n=12) and pola-gambar-berulang (n=10) are ranked with signals.
        # - mengurangi (n=4 < 10) goes to insufficient_data with signal=None!
        ranked = report["l12_lessons_ranked"]
        self.assertEqual(
            [l["lesson_id"] for l in ranked],
            ["teka-teki-angka", "pola-gambar-berulang"],
        )
        self.assertEqual(ranked[0]["signal"], "visual + hint")
        self.assertEqual(ranked[0]["unique_profiles"], 2)
        self.assertTrue(ranked[0]["exact_median"])
        self.assertAlmostEqual(ranked[0]["median_duration_ms"], 11000.0, places=1)
        self.assertEqual(ranked[1]["signal"], "ok")
        self.assertEqual(ranked[1]["unique_profiles"], 2)
        self.assertAlmostEqual(ranked[1]["first_try_rate"], 0.9, places=4)

        insuff = report["l12_lessons_insufficient_data"]
        self.assertEqual([l["lesson_id"] for l in insuff], ["mengurangi"])
        self.assertIsNone(insuff[0]["signal"])
        self.assertEqual(insuff[0]["attempt_count"], 4)
        self.assertEqual(insuff[0]["unique_profiles"], 1)
        self.assertIsNone(insuff[0]["median_duration_ms"])

        # Hardest individual problems uses first-exposure counts (so pola-gambar-berulang-p01
        # has 100% first-try rate, NOT dragged down by daily retries!).
        hardest_map = {p["problem_id"]: p for p in report["hardest_problems"]}
        self.assertEqual(report["hardest_problems"][0]["problem_id"], "teka-teki-angka-p01")
        self.assertAlmostEqual(hardest_map["pola-gambar-berulang-p01"]["first_try_rate"], 1.0, places=4)

        # Markdown contains population labels, insufficient-data section, scope note, and no crash on NULL duration.
        md = ahr.render_markdown(report)
        self.assertIn("First exposure per `(profile_id, problem_id)`", md)
        self.assertIn("Insufficient Data — Level 1–2 Lessons (0 < n < 10; no action signals assigned)", md)
        self.assertIn("`mengurangi`", md)
        self.assertIn("Snapshot and By Source totals include all recorded attempts", md)
        self.assertIn("excludes zero-duration rows and idle outliers > 30 minutes", md)
        # Diagnostics must NOT flag insufficient-data lesson `mengurangi` as an action candidate.
        diag_text = "\n".join(report["diagnostics"])
        self.assertIn("`teka-teki-angka`", diag_text)
        self.assertNotIn("`mengurangi`", diag_text)

    def test_tsv_and_minimal_problem_only_fallback(self):
        tsv = (
            "problem_id\tattempt_count\tfirst_try_count\tavg_hints\tmedian_duration_ms\n"
            "pola-gambar-berulang-p01\t4\t3\t0.25\t2500\n"
            "teka-teki-angka-p01\t4\t1\t1.5\t9500\n"
        )
        rows = ahr.parse_health_rows(tsv)
        self.assertEqual(len(rows), 2)
        report = ahr.build_report_data(rows, self.content, min_lesson_attempts=4)
        self.assertEqual(report["summary"]["difficulty_population"], "all_attempts")
        self.assertEqual(report["summary"]["attempt_count"], 8)
        self.assertAlmostEqual(report["summary"]["first_try_rate"], 0.5, places=4)
        self.assertAlmostEqual(report["summary"]["avg_hints"], 0.875, places=4)
        self.assertEqual(
            [l["lesson_id"] for l in report["l12_lessons_ranked"]],
            ["teka-teki-angka", "pola-gambar-berulang"],
        )

    def test_empty_input_renders_clean_report(self):
        rows = ahr.parse_health_rows("")
        report = ahr.build_report_data(rows, self.content)
        self.assertEqual(report["summary"]["attempt_count"], 0)
        self.assertEqual(len(report["l12_lessons_unattempted"]), 3)
        md = ahr.render_markdown(report)
        self.assertIn("No attempt rows found in input.", md)
        self.assertIn("L1–L2 Lesson Visual Coverage Inventory", md)

    def test_markdown_escaping(self):
        self.assertEqual(ahr._md_escape("A | B\nC   D"), "A \\| B C D")
        self.assertEqual(ahr._md_escape("1234567890", max_len=6), "12345…")

    def test_database_url_env_hides_password_and_sets_timeout(self):
        env, extra = ahr.parse_database_url_to_pg_env(
            "postgres://suugaku:s3cr%40t@127.0.0.1:5432/suugaku_prod?sslmode=require",
            base_env={"PATH": "/usr/bin"},
        )
        self.assertEqual(extra, [])
        self.assertEqual(env["PGHOST"], "127.0.0.1")
        self.assertEqual(env["PGPORT"], "5432")
        self.assertEqual(env["PGUSER"], "suugaku")
        self.assertEqual(env["PGPASSWORD"], "s3cr@t")
        self.assertEqual(env["PGDATABASE"], "suugaku_prod")
        self.assertEqual(env["PGSSLMODE"], "require")
        self.assertIn("default_transaction_read_only=on", env["PGOPTIONS"])
        self.assertIn("statement_timeout=60s", env["PGOPTIONS"])


class TestCliInvocation(unittest.TestCase):
    def test_cli_stdin_markdown_and_json(self):
        proc_md = subprocess.run(
            [sys.executable, "-B", str(SCRIPTS_DIR / "attempt_health_report.py")],
            input=SAMPLE_CSV,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc_md.returncode, 0, proc_md.stderr)
        self.assertIn("Suugaku Attempt-Data Health Report", proc_md.stdout)
        self.assertIn("teka-teki-angka", proc_md.stdout)
        self.assertIn("Insufficient Data — Level 1–2 Lessons", proc_md.stdout)

        proc_json = subprocess.run(
            [
                sys.executable,
                "-B",
                str(SCRIPTS_DIR / "attempt_health_report.py"),
                "--format",
                "json",
                "--min-attempts",
                "5",
                "--min-lesson-attempts",
                "12",
            ],
            input=SAMPLE_CSV,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc_json.returncode, 0, proc_json.stderr)
        data = json.loads(proc_json.stdout)
        self.assertEqual(data["summary"]["attempt_count"], 40)
        self.assertEqual(data["first_exposure_summary"]["attempt_count"], 31)
        self.assertEqual([l["lesson_id"] for l in data["l12_lessons_ranked"]], ["teka-teki-angka"])
        self.assertEqual(
            [l["lesson_id"] for l in data["l12_lessons_insufficient_data"]],
            ["pola-gambar-berulang", "mengurangi"],
        )
        self.assertTrue(all(p["attempt_count"] >= 5 for p in data["hardest_problems"]))


if __name__ == "__main__":
    unittest.main()
