#!/usr/bin/env python3
"""Join Suugaku attempt health metrics with content/ metadata and print a report.

Answers docs/DESIGN.md §8 Q1 ("Apakah tingkat kesulitan level 1–2 pas?") and
ranks Level 1–2 lessons by first-exposure difficulty/hint friction alongside
visual coverage to guide content improvements (e.g. visuals and hint rewrites).

Usage:
  # Pipe CSV from scripts/attempt_health.sql (e.g. via ssh + psql --csv):
  PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60s" \
    psql --csv -v ON_ERROR_STOP=1 --no-psqlrc -f scripts/attempt_health.sql \
    | python3 -B scripts/attempt_health_report.py

  # Or query a local database directly (sets session read-only + 60s timeout):
  python3 -B scripts/attempt_health_report.py --database-url "$DATABASE_URL"

  # Or read a saved CSV/TSV file and emit JSON:
  python3 -B scripts/attempt_health_report.py --input health.csv --format json

Standard library only.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import subprocess
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CONTENT_DIR = REPO_ROOT / "content"
DEFAULT_SQL_PATH = Path(__file__).resolve().parent / "attempt_health.sql"

SOURCE_ORDER = ("lesson", "practice", "daily", "challenge", "simulasi")
DEFAULT_MIN_LESSON_ATTEMPTS = 10


@dataclass(frozen=True)
class ProblemMeta:
    problem_id: str
    origin: str  # "check" | "practice" | "challenge"
    lesson_id: str | None
    lesson_title: str | None
    challenge_id: str | None
    challenge_title: str | None
    unit_id: str
    unit_title: str
    domain: str
    level: int
    difficulty: int
    has_visual: bool
    visual_kind: str | None
    answer_type: str
    hint_count: int
    prompt: str


@dataclass(frozen=True)
class LessonMeta:
    lesson_id: str
    title: str
    unit_id: str
    unit_title: str
    domain: str
    level: int
    order_index: int
    total_problems: int
    visual_problems: int

    @property
    def visual_coverage(self) -> float:
        if self.total_problems <= 0:
            return 0.0
        return self.visual_problems / self.total_problems


@dataclass(frozen=True)
class ContentIndex:
    domains: dict[str, dict[str, Any]]
    domain_order: list[str]
    lessons: dict[str, LessonMeta]
    problems: dict[str, ProblemMeta]


@dataclass(frozen=True)
class HealthRow:
    row_type: str
    problem_id: str
    lesson_id: str
    unit_id: str
    source: str
    attempt_count: int
    unique_profiles: int | None
    first_try_count: int
    first_try_rate: float
    correct_count: int | None
    correct_rate: float | None
    total_hints: int
    avg_hints: float
    hint_used_count: int | None
    hint_usage_rate: float | None
    median_duration_ms: float | None
    p90_duration_ms: float | None
    first_attempt_at: str | None
    last_attempt_at: str | None


@dataclass(frozen=True)
class AggregatedMetrics:
    attempt_count: int
    first_try_count: int
    first_try_rate: float
    correct_count: int | None
    correct_rate: float | None
    total_hints: int
    avg_hints: float
    hint_used_count: int | None
    hint_usage_rate: float | None
    median_duration_ms: float | None
    p90_duration_ms: float | None
    unique_profiles: int | None = None
    exact_median: bool = False


def problem_has_visual(problem: dict[str, Any]) -> tuple[bool, str | None]:
    visual = problem.get("visual")
    if isinstance(visual, dict) and visual.get("kind"):
        return True, str(visual["kind"])
    answer = problem.get("answer")
    if isinstance(answer, dict) and answer.get("type") == "choice_visual":
        return True, "choice_visual"
    return False, None


def load_content_index(content_dir: Path) -> ContentIndex:
    curriculum_path = content_dir / "curriculum.json"
    if not curriculum_path.is_file():
        raise FileNotFoundError(f"Missing curriculum.json at {curriculum_path}")

    curriculum = json.loads(curriculum_path.read_text(encoding="utf-8"))
    domains = {d["id"]: d for d in curriculum["domains"]}
    domain_order = [d["id"] for d in curriculum["domains"]]

    lessons: dict[str, LessonMeta] = {}
    problems: dict[str, ProblemMeta] = {}
    lesson_order = 0

    for unit_id in curriculum["units"]:
        unit_path = content_dir / "units" / f"{unit_id}.json"
        unit = json.loads(unit_path.read_text(encoding="utf-8"))
        level = int(unit["level"])
        domain = str(unit["domain"])
        unit_title = str(unit["title"])

        for lesson_id in unit.get("lessons", []):
            lesson_path = content_dir / "lessons" / f"{lesson_id}.json"
            lesson = json.loads(lesson_path.read_text(encoding="utf-8"))
            lesson_title = str(lesson["title"])

            lesson_problems: list[tuple[str, dict[str, Any]]] = []
            for step in lesson.get("steps", []):
                if step.get("type") == "check" and isinstance(step.get("problem"), dict):
                    lesson_problems.append(("check", step["problem"]))
            for prob in lesson.get("practice", []):
                lesson_problems.append(("practice", prob))

            visual_count = 0
            for origin, prob in lesson_problems:
                has_vis, vis_kind = problem_has_visual(prob)
                if has_vis:
                    visual_count += 1
                pid = str(prob["id"])
                problems[pid] = ProblemMeta(
                    problem_id=pid,
                    origin=origin,
                    lesson_id=lesson_id,
                    lesson_title=lesson_title,
                    challenge_id=None,
                    challenge_title=None,
                    unit_id=unit_id,
                    unit_title=unit_title,
                    domain=domain,
                    level=level,
                    difficulty=int(prob["difficulty"]),
                    has_visual=has_vis,
                    visual_kind=vis_kind,
                    answer_type=str(prob.get("answer", {}).get("type", "")),
                    hint_count=len(prob.get("hints", [])),
                    prompt=str(prob.get("prompt", "")),
                )

            lessons[lesson_id] = LessonMeta(
                lesson_id=lesson_id,
                title=lesson_title,
                unit_id=unit_id,
                unit_title=unit_title,
                domain=domain,
                level=level,
                order_index=lesson_order,
                total_problems=len(lesson_problems),
                visual_problems=visual_count,
            )
            lesson_order += 1

        for challenge_id in unit.get("challenges", []):
            challenge_path = content_dir / "challenges" / f"{challenge_id}.json"
            challenge = json.loads(challenge_path.read_text(encoding="utf-8"))
            challenge_title = str(challenge["title"])
            challenge_level = int(challenge.get("level", level))

            for prob in challenge.get("problems", []):
                has_vis, vis_kind = problem_has_visual(prob)
                pid = str(prob["id"])
                problems[pid] = ProblemMeta(
                    problem_id=pid,
                    origin="challenge",
                    lesson_id=None,
                    lesson_title=None,
                    challenge_id=challenge_id,
                    challenge_title=challenge_title,
                    unit_id=unit_id,
                    unit_title=unit_title,
                    domain=domain,
                    level=challenge_level,
                    difficulty=int(prob["difficulty"]),
                    has_visual=has_vis,
                    visual_kind=vis_kind,
                    answer_type=str(prob.get("answer", {}).get("type", "")),
                    hint_count=len(prob.get("hints", [])),
                    prompt=str(prob.get("prompt", "")),
                )

    return ContentIndex(
        domains=domains,
        domain_order=domain_order,
        lessons=lessons,
        problems=problems,
    )


def _parse_int(val: str | None) -> int | None:
    if val is None:
        return None
    s = val.strip()
    if s == "" or s.lower() == "null":
        return None
    return int(float(s))


def _parse_float(val: str | None) -> float | None:
    if val is None:
        return None
    s = val.strip()
    if s == "" or s.lower() == "null":
        return None
    return float(s)


def _parse_str(val: str | None) -> str:
    if val is None:
        return ""
    return val.strip()


def _detect_delimiter(text: str, explicit: str | None = None) -> str:
    if explicit in ("csv", ","):
        return ","
    if explicit in ("tsv", "\t", "\\t"):
        return "\t"
    for line in text.splitlines():
        if line.strip():
            return "\t" if line.count("\t") > line.count(",") else ","
    return ","


def parse_health_rows(text: str, delimiter: str | None = None) -> list[HealthRow]:
    cleaned = text.lstrip("\ufeff")
    if not cleaned.strip():
        return []

    delim = _detect_delimiter(cleaned, delimiter)
    reader = csv.DictReader(io.StringIO(cleaned), delimiter=delim)
    if not reader.fieldnames:
        return []

    fields = {f.strip() for f in reader.fieldnames if f is not None}
    if "attempt_count" not in fields:
        raise ValueError(
            f"Input is missing required column 'attempt_count' (found: {sorted(fields)})"
        )

    rows: list[HealthRow] = []
    for raw in reader:
        norm = {k.strip(): v for k, v in raw.items() if k is not None}
        attempt_count = _parse_int(norm.get("attempt_count"))
        if attempt_count is None or attempt_count <= 0:
            continue

        row_type = _parse_str(norm.get("row_type"))
        problem_id = _parse_str(norm.get("problem_id"))
        lesson_id = _parse_str(norm.get("lesson_id"))
        unit_id = _parse_str(norm.get("unit_id"))
        source = _parse_str(norm.get("source"))

        if not row_type:
            row_type = "problem_source" if source else "problem"

        first_try_count = _parse_int(norm.get("first_try_count"))
        first_try_rate = _parse_float(norm.get("first_try_rate"))
        if first_try_count is None and first_try_rate is not None:
            first_try_count = round(first_try_rate * attempt_count)
        elif first_try_count is None:
            first_try_count = 0
        if first_try_rate is None:
            first_try_rate = first_try_count / attempt_count

        correct_count = _parse_int(norm.get("correct_count"))
        correct_rate = _parse_float(norm.get("correct_rate"))
        if correct_count is None and correct_rate is not None:
            correct_count = round(correct_rate * attempt_count)
        elif correct_rate is None and correct_count is not None:
            correct_rate = correct_count / attempt_count

        total_hints = _parse_int(norm.get("total_hints"))
        avg_hints = _parse_float(norm.get("avg_hints"))
        if total_hints is None and avg_hints is not None:
            total_hints = round(avg_hints * attempt_count)
        elif total_hints is None:
            total_hints = 0
        if avg_hints is None:
            avg_hints = total_hints / attempt_count

        hint_used_count = _parse_int(norm.get("hint_used_count"))
        hint_usage_rate = _parse_float(norm.get("hint_usage_rate"))
        if hint_used_count is None and hint_usage_rate is not None:
            hint_used_count = round(hint_usage_rate * attempt_count)
        elif hint_usage_rate is None and hint_used_count is not None:
            hint_usage_rate = hint_used_count / attempt_count

        rows.append(
            HealthRow(
                row_type=row_type,
                problem_id=problem_id,
                lesson_id=lesson_id,
                unit_id=unit_id,
                source=source,
                attempt_count=attempt_count,
                unique_profiles=_parse_int(norm.get("unique_profiles")),
                first_try_count=first_try_count,
                first_try_rate=first_try_rate,
                correct_count=correct_count,
                correct_rate=correct_rate,
                total_hints=total_hints,
                avg_hints=avg_hints,
                hint_used_count=hint_used_count,
                hint_usage_rate=hint_usage_rate,
                median_duration_ms=_parse_float(norm.get("median_duration_ms")),
                p90_duration_ms=_parse_float(norm.get("p90_duration_ms")),
                first_attempt_at=_parse_str(norm.get("first_attempt_at")) or None,
                last_attempt_at=_parse_str(norm.get("last_attempt_at")) or None,
            )
        )

    return rows


def weighted_median(pairs: list[tuple[float, int]]) -> float | None:
    """Compute the weighted median of (value, weight) pairs.

    Matches the exact standard median when all weights are equal.
    """
    valid = sorted((v, w) for v, w in pairs if w > 0)
    if not valid:
        return None
    total_w = sum(w for _, w in valid)
    half = total_w / 2.0
    cum = 0
    for idx, (val, weight) in enumerate(valid):
        cum += weight
        if cum > half:
            return float(val)
        if cum == half and idx + 1 < len(valid):
            return (float(val) + float(valid[idx + 1][0])) / 2.0
    return float(valid[-1][0])


def aggregate_rows(
    rows: list[HealthRow],
    exact_override: HealthRow | None = None,
) -> AggregatedMetrics | None:
    if not rows:
        return None
    attempt_count = sum(r.attempt_count for r in rows)
    if attempt_count <= 0:
        return None

    first_try_count = sum(r.first_try_count for r in rows)
    total_hints = sum(r.total_hints for r in rows)

    if all(r.correct_count is not None for r in rows):
        correct_count: int | None = sum(r.correct_count or 0 for r in rows)
        correct_rate: float | None = correct_count / attempt_count
    else:
        correct_count = None
        correct_rate = None

    if all(r.hint_used_count is not None for r in rows):
        hint_used_count: int | None = sum(r.hint_used_count or 0 for r in rows)
        hint_usage_rate: float | None = hint_used_count / attempt_count
    else:
        hint_used_count = None
        hint_usage_rate = None

    exact_median = False
    unique_profiles: int | None = None
    p90_duration_ms: float | None = None

    if exact_override is not None and exact_override.attempt_count == attempt_count:
        median_duration_ms = exact_override.median_duration_ms
        p90_duration_ms = exact_override.p90_duration_ms
        unique_profiles = exact_override.unique_profiles
        exact_median = median_duration_ms is not None
    elif len(rows) == 1:
        median_duration_ms = rows[0].median_duration_ms
        p90_duration_ms = rows[0].p90_duration_ms
        unique_profiles = rows[0].unique_profiles
        exact_median = median_duration_ms is not None
    else:
        median_pairs = [
            (r.median_duration_ms, r.attempt_count)
            for r in rows
            if r.median_duration_ms is not None
        ]
        median_duration_ms = weighted_median(median_pairs)
        if exact_override is not None and exact_override.unique_profiles is not None:
            unique_profiles = exact_override.unique_profiles

    return AggregatedMetrics(
        attempt_count=attempt_count,
        first_try_count=first_try_count,
        first_try_rate=first_try_count / attempt_count,
        correct_count=correct_count,
        correct_rate=correct_rate,
        total_hints=total_hints,
        avg_hints=total_hints / attempt_count,
        hint_used_count=hint_used_count,
        hint_usage_rate=hint_usage_rate,
        median_duration_ms=median_duration_ms,
        p90_duration_ms=p90_duration_ms,
        unique_profiles=unique_profiles,
        exact_median=exact_median,
    )


def _synthesize_problem_rows(problem_source_rows: list[HealthRow]) -> list[HealthRow]:
    grouped: dict[str, list[HealthRow]] = defaultdict(list)
    for row in problem_source_rows:
        if row.problem_id:
            grouped[row.problem_id].append(row)

    synthesized: list[HealthRow] = []
    for pid, grp in grouped.items():
        agg = aggregate_rows(grp)
        if agg is None:
            continue
        lesson_id = next((r.lesson_id for r in grp if r.lesson_id), "")
        unit_id = next((r.unit_id for r in grp if r.unit_id), "")
        first_ts = min((r.first_attempt_at for r in grp if r.first_attempt_at), default=None)
        last_ts = max((r.last_attempt_at for r in grp if r.last_attempt_at), default=None)
        synthesized.append(
            HealthRow(
                row_type="problem",
                problem_id=pid,
                lesson_id=lesson_id,
                unit_id=unit_id,
                source="",
                attempt_count=agg.attempt_count,
                unique_profiles=agg.unique_profiles,
                first_try_count=agg.first_try_count,
                first_try_rate=agg.first_try_rate,
                correct_count=agg.correct_count,
                correct_rate=agg.correct_rate,
                total_hints=agg.total_hints,
                avg_hints=agg.avg_hints,
                hint_used_count=agg.hint_used_count,
                hint_usage_rate=agg.hint_usage_rate,
                median_duration_ms=agg.median_duration_ms,
                p90_duration_ms=agg.p90_duration_ms,
                first_attempt_at=first_ts,
                last_attempt_at=last_ts,
            )
        )
    return synthesized


def lesson_priority_signal(
    first_try_rate: float, avg_hints: float, visual_coverage: float
) -> str:
    low_first_try = first_try_rate < 0.75
    high_hints = avg_hints >= 0.50
    low_visual = visual_coverage < 0.50
    if low_first_try or high_hints:
        if low_visual and high_hints:
            return "visual + hint"
        if low_visual:
            return "add visual"
        if high_hints:
            return "rewrite hints"
        return "check difficulty"
    if low_visual:
        return "ok (low visual)"
    return "ok"


def _metrics_dict(m: AggregatedMetrics) -> dict[str, Any]:
    return {
        "attempt_count": m.attempt_count,
        "unique_profiles": m.unique_profiles,
        "first_try_count": m.first_try_count,
        "first_try_rate": round(m.first_try_rate, 4),
        "correct_count": m.correct_count,
        "correct_rate": round(m.correct_rate, 4) if m.correct_rate is not None else None,
        "total_hints": m.total_hints,
        "avg_hints": round(m.avg_hints, 4),
        "hint_used_count": m.hint_used_count,
        "hint_usage_rate": round(m.hint_usage_rate, 4) if m.hint_usage_rate is not None else None,
        "median_duration_ms": round(m.median_duration_ms, 1) if m.median_duration_ms is not None else None,
        "p90_duration_ms": round(m.p90_duration_ms, 1) if m.p90_duration_ms is not None else None,
        "exact_median": m.exact_median,
    }


def build_report_data(
    rows: list[HealthRow],
    content: ContentIndex,
    *,
    min_attempts: int = 1,
    min_lesson_attempts: int = DEFAULT_MIN_LESSON_ATTEMPTS,
    top_problems: int = 20,
) -> dict[str, Any]:
    overall_rows = [r for r in rows if r.row_type == "overall"]
    source_rows = [r for r in rows if r.row_type == "source"]
    problem_source_rows = [r for r in rows if r.row_type == "problem_source" and r.problem_id]

    fe_overall_rows = [r for r in rows if r.row_type == "first_exposure_overall"]
    fe_lesson_rows = {
        r.lesson_id: r for r in rows if r.row_type == "first_exposure_lesson" and r.lesson_id
    }
    fe_problem_rows = [
        r for r in rows if r.row_type == "first_exposure_problem" and r.problem_id
    ]

    legacy_lesson_rows = {r.lesson_id: r for r in rows if r.row_type == "lesson" and r.lesson_id}
    legacy_problem_rows = [r for r in rows if r.row_type == "problem" and r.problem_id]

    # Prefer first-exposure rows for Q1 difficulty & lesson calibration so
    # Leitner daily reviews and repeat retries do not bias difficulty metrics.
    if fe_problem_rows:
        difficulty_population = "first_exposure"
        problem_rows = fe_problem_rows
        sql_lesson_rows = fe_lesson_rows
    else:
        difficulty_population = "all_attempts"
        problem_rows = (
            legacy_problem_rows
            if legacy_problem_rows
            else _synthesize_problem_rows(problem_source_rows)
        )
        sql_lesson_rows = legacy_lesson_rows

    if not source_rows and problem_source_rows:
        by_src: dict[str, list[HealthRow]] = defaultdict(list)
        for r in problem_source_rows:
            if r.source:
                by_src[r.source].append(r)
        for src, grp in by_src.items():
            agg = aggregate_rows(grp)
            if agg is None:
                continue
            source_rows.append(
                HealthRow(
                    row_type="source",
                    problem_id="",
                    lesson_id="",
                    unit_id="",
                    source=src,
                    attempt_count=agg.attempt_count,
                    unique_profiles=agg.unique_profiles,
                    first_try_count=agg.first_try_count,
                    first_try_rate=agg.first_try_rate,
                    correct_count=agg.correct_count,
                    correct_rate=agg.correct_rate,
                    total_hints=agg.total_hints,
                    avg_hints=agg.avg_hints,
                    hint_used_count=agg.hint_used_count,
                    hint_usage_rate=agg.hint_usage_rate,
                    median_duration_ms=agg.median_duration_ms,
                    p90_duration_ms=agg.p90_duration_ms,
                    first_attempt_at=None,
                    last_attempt_at=None,
                )
            )

    overall_row = overall_rows[0] if overall_rows else None
    overall_agg = (
        aggregate_rows([overall_row], exact_override=overall_row)
        if overall_row is not None
        else aggregate_rows(problem_rows)
    )

    fe_overall_row = fe_overall_rows[0] if fe_overall_rows else None
    if fe_overall_row is not None:
        fe_overall_agg = aggregate_rows([fe_overall_row], exact_override=fe_overall_row)
    elif difficulty_population == "first_exposure":
        fe_overall_agg = aggregate_rows(problem_rows)
    else:
        fe_overall_agg = None

    first_attempt_at = (
        overall_row.first_attempt_at
        if overall_row and overall_row.first_attempt_at
        else min((r.first_attempt_at for r in problem_rows if r.first_attempt_at), default=None)
    )
    last_attempt_at = (
        overall_row.last_attempt_at
        if overall_row and overall_row.last_attempt_at
        else max((r.last_attempt_at for r in problem_rows if r.last_attempt_at), default=None)
    )

    # Partition problem rows into mapped (present in content/) vs unmapped (legacy/deleted).
    mapped: list[tuple[HealthRow, ProblemMeta]] = []
    unmapped: list[HealthRow] = []
    for r in problem_rows:
        meta = content.problems.get(r.problem_id)
        if meta is None:
            unmapped.append(r)
        else:
            mapped.append((r, meta))

    # Content totals per level.
    content_problems_by_level: dict[int, int] = defaultdict(int)
    for meta in content.problems.values():
        content_problems_by_level[meta.level] += 1

    # By source (all attempts).
    def _source_sort_key(r: HealthRow) -> tuple[int, str]:
        try:
            return (SOURCE_ORDER.index(r.source), r.source)
        except ValueError:
            return (len(SOURCE_ORDER), r.source)

    by_source = []
    for r in sorted(source_rows, key=_source_sort_key):
        agg = aggregate_rows([r], exact_override=r)
        if agg is not None:
            by_source.append({"source": r.source, **_metrics_dict(agg)})

    # Difficulty groupings (first exposure per (profile_id, problem_id) when available).
    rows_by_level: dict[int, list[HealthRow]] = defaultdict(list)
    rows_by_level_diff: dict[tuple[int, int], list[HealthRow]] = defaultdict(list)
    rows_by_diff: dict[int, list[HealthRow]] = defaultdict(list)
    rows_by_lesson: dict[str, list[HealthRow]] = defaultdict(list)
    l12_visual_rows: dict[bool, list[HealthRow]] = {True: [], False: []}

    for r, meta in mapped:
        rows_by_level[meta.level].append(r)
        rows_by_level_diff[(meta.level, meta.difficulty)].append(r)
        rows_by_diff[meta.difficulty].append(r)
        if meta.lesson_id is not None:
            rows_by_lesson[meta.lesson_id].append(r)
        if meta.level in (1, 2):
            l12_visual_rows[meta.has_visual].append(r)

    by_level = []
    for level in sorted(rows_by_level):
        agg = aggregate_rows(rows_by_level[level])
        if agg is None:
            continue
        by_level.append(
            {
                "level": level,
                "problems_attempted": len(rows_by_level[level]),
                "problems_total": content_problems_by_level.get(level, 0),
                **_metrics_dict(agg),
            }
        )

    by_difficulty = []
    for diff in sorted(rows_by_diff):
        agg = aggregate_rows(rows_by_diff[diff])
        if agg is None:
            continue
        by_difficulty.append(
            {
                "difficulty": diff,
                "problems_attempted": len(rows_by_diff[diff]),
                **_metrics_dict(agg),
            }
        )

    by_level_difficulty = []
    for level, diff in sorted(rows_by_level_diff):
        agg = aggregate_rows(rows_by_level_diff[(level, diff)])
        if agg is None:
            continue
        by_level_difficulty.append(
            {
                "level": level,
                "difficulty": diff,
                "problems_attempted": len(rows_by_level_diff[(level, diff)]),
                **_metrics_dict(agg),
            }
        )

    l12_visual_comparison = []
    for has_vis in (True, False):
        agg = aggregate_rows(l12_visual_rows[has_vis])
        if agg is None:
            continue
        l12_visual_comparison.append(
            {
                "has_visual": has_vis,
                "problems_attempted": len(l12_visual_rows[has_vis]),
                **_metrics_dict(agg),
            }
        )

    # L1-L2 lesson ranking: only lessons with >= min_lesson_attempts get ranked
    # and assigned action signals; lessons below the threshold go to
    # `l12_lessons_insufficient_data` with `signal = None`.
    l12_lessons_ranked = []
    l12_lessons_insufficient_data = []
    l12_lessons_unattempted = []
    for lesson in sorted(content.lessons.values(), key=lambda l: l.order_index):
        if lesson.level not in (1, 2):
            continue
        grp = rows_by_lesson.get(lesson.lesson_id, [])
        base_info = {
            "lesson_id": lesson.lesson_id,
            "title": lesson.title,
            "unit_id": lesson.unit_id,
            "domain": lesson.domain,
            "level": lesson.level,
            "visual_problems": lesson.visual_problems,
            "total_problems": lesson.total_problems,
            "visual_coverage": round(lesson.visual_coverage, 4),
        }
        if grp:
            agg = aggregate_rows(grp, exact_override=sql_lesson_rows.get(lesson.lesson_id))
            assert agg is not None
            entry = {
                **base_info,
                "problems_attempted": len(grp),
                **_metrics_dict(agg),
            }
            if agg.attempt_count >= min_lesson_attempts:
                entry["signal"] = lesson_priority_signal(
                    agg.first_try_rate, agg.avg_hints, lesson.visual_coverage
                )
                l12_lessons_ranked.append(entry)
            else:
                entry["signal"] = None
                l12_lessons_insufficient_data.append(entry)
        else:
            l12_lessons_unattempted.append(base_info)

    l12_lessons_ranked.sort(
        key=lambda item: (
            item["first_try_rate"],
            -item["avg_hints"],
            item["visual_coverage"],
            -item["attempt_count"],
            item["level"],
            item["lesson_id"],
        )
    )
    l12_lessons_insufficient_data.sort(
        key=lambda item: (
            -item["attempt_count"],
            item["first_try_rate"],
            item["level"],
            item["lesson_id"],
        )
    )
    l12_lessons_unattempted.sort(
        key=lambda item: (item["visual_coverage"], item["level"], item["lesson_id"])
    )

    # Top hardest individual problems (filtered by min_attempts).
    hardest_candidates = [
        (r, meta) for r, meta in mapped if r.attempt_count >= min_attempts
    ]
    hardest_candidates.sort(
        key=lambda pair: (
            pair[0].first_try_rate,
            -pair[0].avg_hints,
            -pair[0].attempt_count,
            pair[1].level,
            pair[0].problem_id,
        )
    )
    hardest_problems = []
    for r, meta in hardest_candidates[:top_problems]:
        hardest_problems.append(
            {
                "problem_id": meta.problem_id,
                "level": meta.level,
                "domain": meta.domain,
                "lesson_id": meta.lesson_id,
                "challenge_id": meta.challenge_id,
                "origin": meta.origin,
                "difficulty": meta.difficulty,
                "has_visual": meta.has_visual,
                "visual_kind": meta.visual_kind,
                "hint_count": meta.hint_count,
                "prompt": meta.prompt,
                "attempt_count": r.attempt_count,
                "unique_profiles": r.unique_profiles,
                "first_try_count": r.first_try_count,
                "first_try_rate": round(r.first_try_rate, 4),
                "avg_hints": round(r.avg_hints, 4),
                "median_duration_ms": (
                    round(r.median_duration_ms, 1) if r.median_duration_ms is not None else None
                ),
            }
        )

    diagnostics = _build_q1_diagnostics(
        by_level=by_level,
        by_level_difficulty=by_level_difficulty,
        l12_visual_comparison=l12_visual_comparison,
        l12_lessons_ranked=l12_lessons_ranked,
        l12_lessons_insufficient_data=l12_lessons_insufficient_data,
        min_lesson_attempts=min_lesson_attempts,
    )

    return {
        "summary": {
            "first_attempt_at": first_attempt_at,
            "last_attempt_at": last_attempt_at,
            "difficulty_population": difficulty_population,
            "unique_problems_attempted": len(problem_rows),
            "mapped_problems_attempted": len(mapped),
            "unmapped_problems_attempted": len(unmapped),
            "unmapped_attempts": sum(r.attempt_count for r in unmapped),
            "content_total_problems": len(content.problems),
            **(_metrics_dict(overall_agg) if overall_agg is not None else {"attempt_count": 0}),
        },
        "first_exposure_summary": (
            _metrics_dict(fe_overall_agg) if fe_overall_agg is not None else None
        ),
        "by_source": by_source,
        "by_level": by_level,
        "by_difficulty": by_difficulty,
        "by_level_difficulty": by_level_difficulty,
        "l12_visual_comparison": l12_visual_comparison,
        "l12_lessons_ranked": l12_lessons_ranked,
        "l12_lessons_insufficient_data": l12_lessons_insufficient_data,
        "l12_lessons_unattempted": l12_lessons_unattempted,
        "hardest_problems": hardest_problems,
        "unmapped_problem_ids": sorted(r.problem_id for r in unmapped),
        "diagnostics": diagnostics,
        "config": {
            "min_attempts": min_attempts,
            "min_lesson_attempts": min_lesson_attempts,
            "top_problems": top_problems,
        },
    }


def _build_q1_diagnostics(
    *,
    by_level: list[dict[str, Any]],
    by_level_difficulty: list[dict[str, Any]],
    l12_visual_comparison: list[dict[str, Any]],
    l12_lessons_ranked: list[dict[str, Any]],
    l12_lessons_insufficient_data: list[dict[str, Any]],
    min_lesson_attempts: int,
) -> list[str]:
    notes: list[str] = []
    level_map = {item["level"]: item for item in by_level}

    for lvl in (1, 2):
        item = level_map.get(lvl)
        if item is None:
            notes.append(f"Level {lvl}: no first-exposure attempts recorded yet.")
            continue
        ftr = item["first_try_rate"] * 100.0
        hints = item["avg_hints"]
        n = item["attempt_count"]
        if ftr < 70.0:
            assessment = "likely too hard (<70% first-try)"
        elif ftr > 92.0 and hints < 0.15:
            assessment = "very easy (>92% first-try, minimal hints)"
        else:
            assessment = "in healthy range (70%–92% first-try)"
        notes.append(
            f"Level {lvl}: {ftr:.1f}% first-try, {hints:.2f} avg hints across {n} first-exposure attempts — {assessment}."
        )

        diffs = {
            d["difficulty"]: d
            for d in by_level_difficulty
            if d["level"] == lvl
        }
        if 1 in diffs and diffs[1]["first_try_rate"] < 0.75:
            notes.append(
                f"Level {lvl} D1 first-try rate is {diffs[1]['first_try_rate']*100:.1f}% (<75%) — entry problems may need gentler ramp or visuals."
            )
        if 1 in diffs and 2 in diffs and diffs[2]["first_try_rate"] > diffs[1]["first_try_rate"] + 0.05:
            notes.append(
                f"Level {lvl} calibration check: D2 ({diffs[2]['first_try_rate']*100:.1f}%) is easier than D1 ({diffs[1]['first_try_rate']*100:.1f}%)."
            )
        if 2 in diffs and 3 in diffs and diffs[3]["first_try_rate"] > diffs[2]["first_try_rate"] + 0.05:
            notes.append(
                f"Level {lvl} calibration check: D3 ({diffs[3]['first_try_rate']*100:.1f}%) is easier than D2 ({diffs[2]['first_try_rate']*100:.1f}%)."
            )

    vis_map = {item["has_visual"]: item for item in l12_visual_comparison}
    if True in vis_map and False in vis_map:
        v_ftr = vis_map[True]["first_try_rate"] * 100.0
        nv_ftr = vis_map[False]["first_try_rate"] * 100.0
        delta = v_ftr - nv_ftr
        notes.append(
            f"L1–L2 visual gap: problems with visuals average {v_ftr:.1f}% first-try vs {nv_ftr:.1f}% without visuals ({delta:+.1f} pp)."
        )

    flagged = [
        l for l in l12_lessons_ranked
        if l["signal"] in ("visual + hint", "add visual", "rewrite hints", "check difficulty")
    ]
    if flagged:
        top_names = ", ".join(
            f"`{l['lesson_id']}` (L{l['level']}, n={l['attempt_count']}, {l['first_try_rate']*100:.0f}% 1st-try, {l['visual_coverage']*100:.0f}% vis, {l['signal']})"
            for l in flagged[:5]
        )
        notes.append(f"Top L1–L2 action candidates for `suugaku-nnb`: {top_names}.")
    elif l12_lessons_insufficient_data and not l12_lessons_ranked:
        notes.append(
            f"No L1–L2 lessons have reached the minimum sample threshold (≥{min_lesson_attempts} first-exposure attempts) yet; "
            f"{len(l12_lessons_insufficient_data)} lesson(s) appear in Insufficient Data below."
        )

    return notes


def _fmt_pct(val: float | None) -> str:
    if val is None:
        return "—"
    return f"{val * 100.0:.1f}%"


def _fmt_float(val: float | None, digits: int = 2) -> str:
    if val is None:
        return "—"
    return f"{val:.{digits}f}"


def _fmt_ms(val: float | None) -> str:
    if val is None:
        return "—"
    return f"{round(val):,}"


def _fmt_ms_with_sec(val: float | None) -> str:
    if val is None:
        return "—"
    return f"{val / 1000.0:.1f}s ({round(val):,} ms)"


def _fmt_opt_int(val: int | None) -> str:
    if val is None:
        return "—"
    return f"{val:,}"


def _md_escape(text: str, max_len: int | None = None) -> str:
    collapsed = " ".join(text.split())
    if max_len is not None and len(collapsed) > max_len:
        collapsed = collapsed[: max_len - 1].rstrip() + "…"
    return collapsed.replace("|", "\\|")


def render_markdown(report: dict[str, Any]) -> str:
    lines: list[str] = []
    s = report["summary"]
    fe = report.get("first_exposure_summary")
    pop_label = (
        "First exposure per `(profile_id, problem_id)` — excludes repeat retries and Leitner review bias"
        if s["difficulty_population"] == "first_exposure"
        else "All attempts (fallback — input did not contain `first_exposure_*` rows)"
    )

    lines.append("# Suugaku Attempt-Data Health Report")
    lines.append("")
    lines.append(
        "> Answers `docs/DESIGN.md §8` Q1 (*\"Apakah tingkat kesulitan level 1–2 pas?\"*) "
        "and ranks Level 1–2 lessons to guide visuals and hint rewrites (`suugaku-nnb`)."
    )
    lines.append("")

    if s["attempt_count"] == 0:
        lines.append("## Snapshot")
        lines.append("")
        lines.append("No attempt rows found in input.")
        lines.append("")
        lines.append("## L1–L2 Lesson Visual Coverage Inventory (0 attempts)")
        lines.append("")
        lines.append("| Level | Domain | Lesson | Visual Coverage |")
        lines.append("|---:|---|---|---:|")
        for l in report["l12_lessons_unattempted"]:
            lines.append(
                f"| L{l['level']} | `{l['domain']}` | `{l['lesson_id']}` ({_md_escape(l['title'])}) "
                f"| {l['visual_problems']}/{l['total_problems']} ({_fmt_pct(l['visual_coverage'])}) |"
            )
        lines.append("")
        return "\n".join(lines)

    lines.append("## Snapshot (All Recorded Attempts)")
    lines.append("")
    window = (
        f"{s['first_attempt_at']} .. {s['last_attempt_at']}"
        if s["first_attempt_at"] and s["last_attempt_at"]
        else "—"
    )
    lines.append(f"- **Window**: {window}")
    profiles_str = f" across **{s['unique_profiles']}** profile(s)" if s.get("unique_profiles") is not None else ""
    lines.append(
        f"- **All-attempts volume**: **{s['attempt_count']:,}** attempts{profiles_str}, "
        f"**{s['mapped_problems_attempted']}** / {s['content_total_problems']} content problems attempted"
    )
    lines.append(
        f"- **All-attempts accuracy**: **{_fmt_pct(s['first_try_rate'])}** first-try ({s['first_try_count']:,}/{s['attempt_count']:,})"
        + (f", **{_fmt_pct(s['correct_rate'])}** eventual correct" if s.get("correct_rate") is not None else "")
    )
    lines.append(
        f"- **All-attempts hints**: **{_fmt_float(s['avg_hints'])}** avg hints/attempt"
        + (f" ({_fmt_pct(s['hint_usage_rate'])} used ≥1 hint)" if s.get("hint_usage_rate") is not None else "")
    )
    lines.append(
        f"- **All-attempts duration**: median **{_fmt_ms_with_sec(s['median_duration_ms'])}**"
        + (f", p90 **{_fmt_ms_with_sec(s['p90_duration_ms'])}**" if s.get("p90_duration_ms") is not None else "")
    )
    if fe is not None:
        lines.append(
            f"- **First-exposure volume**: **{fe['attempt_count']:,}** initial `(profile_id, problem_id)` exposures — "
            f"**{_fmt_pct(fe['first_try_rate'])}** first-try, **{_fmt_float(fe['avg_hints'])}** avg hints, "
            f"median **{_fmt_ms_with_sec(fe['median_duration_ms'])}**"
        )
    lines.append(
        "- **Scope note**: Snapshot and By Source totals include all recorded attempts (including any unmapped/legacy `problem_id`s); "
        f"all curriculum difficulty tables below cover mapped `content/` problems on **{pop_label}**."
    )
    if s["unmapped_attempts"] > 0:
        lines.append(
            f"- **Unmapped/legacy IDs**: {s['unmapped_attempts']:,} first-exposure row(s) across "
            f"{s['unmapped_problems_attempted']} problem ID(s) not in current `content/` (excluded from curriculum tables below)."
        )
    lines.append("")

    if report["diagnostics"]:
        lines.append("## Q1 Diagnostic Highlights")
        lines.append("")
        lines.append(f"_Population: {pop_label}._")
        lines.append("")
        for note in report["diagnostics"]:
            lines.append(f"- {note}")
        lines.append("")

    if report["by_source"]:
        lines.append("## By Source (All Recorded Attempts)")
        lines.append("")
        lines.append("| Source | Attempts | Profiles | First-Try % | Correct % | Avg Hints | Hint % | Median (ms) | P90 (ms) |")
        lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
        for row in report["by_source"]:
            lines.append(
                f"| `{row['source']}` | {row['attempt_count']:,} | {_fmt_opt_int(row.get('unique_profiles'))} "
                f"| {_fmt_pct(row['first_try_rate'])} | {_fmt_pct(row['correct_rate'])} "
                f"| {_fmt_float(row['avg_hints'])} | {_fmt_pct(row['hint_usage_rate'])} "
                f"| {_fmt_ms(row['median_duration_ms'])} | {_fmt_ms(row['p90_duration_ms'])} |"
            )
        lines.append("")

    if report["by_level"]:
        lines.append("## By Level")
        lines.append("")
        lines.append(f"_Population: {pop_label}._")
        lines.append("")
        lines.append("| Level | Attempts (n) | Problems | First-Try % | Correct % | Avg Hints | Hint % | Median (ms)* |")
        lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|")
        for row in report["by_level"]:
            lines.append(
                f"| L{row['level']} | {row['attempt_count']:,} "
                f"| {row['problems_attempted']}/{row['problems_total']} "
                f"| {_fmt_pct(row['first_try_rate'])} | {_fmt_pct(row['correct_rate'])} "
                f"| {_fmt_float(row['avg_hints'])} | {_fmt_pct(row['hint_usage_rate'])} "
                f"| {_fmt_ms(row['median_duration_ms'])} |"
            )
        lines.append("")

    if report["by_level_difficulty"]:
        lines.append("## By Level × Difficulty")
        lines.append("")
        lines.append(f"_Population: {pop_label}._")
        lines.append("")
        lines.append("| Level | Difficulty | Attempts (n) | Problems | First-Try % | Correct % | Avg Hints | Hint % | Median (ms)* |")
        lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
        for row in report["by_level_difficulty"]:
            lines.append(
                f"| L{row['level']} | D{row['difficulty']} | {row['attempt_count']:,} "
                f"| {row['problems_attempted']} | {_fmt_pct(row['first_try_rate'])} "
                f"| {_fmt_pct(row['correct_rate'])} | {_fmt_float(row['avg_hints'])} "
                f"| {_fmt_pct(row['hint_usage_rate'])} | {_fmt_ms(row['median_duration_ms'])} |"
            )
        lines.append("")

    if report["by_difficulty"]:
        lines.append("## By Difficulty (All Levels)")
        lines.append("")
        lines.append(f"_Population: {pop_label}._")
        lines.append("")
        lines.append("| Difficulty | Attempts (n) | Problems | First-Try % | Correct % | Avg Hints | Hint % | Median (ms)* |")
        lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|")
        for row in report["by_difficulty"]:
            lines.append(
                f"| D{row['difficulty']} | {row['attempt_count']:,} | {row['problems_attempted']} "
                f"| {_fmt_pct(row['first_try_rate'])} | {_fmt_pct(row['correct_rate'])} "
                f"| {_fmt_float(row['avg_hints'])} | {_fmt_pct(row['hint_usage_rate'])} "
                f"| {_fmt_ms(row['median_duration_ms'])} |"
            )
        lines.append("")

    if report["l12_visual_comparison"]:
        lines.append("## L1–L2 Visual vs Non-Visual")
        lines.append("")
        lines.append(f"_Population: {pop_label}._")
        lines.append("")
        lines.append("| Has Visual | Attempts (n) | Problems | First-Try % | Avg Hints | Hint % | Median (ms)* |")
        lines.append("|---|---:|---:|---:|---:|---:|---:|")
        for row in report["l12_visual_comparison"]:
            label = "Yes" if row["has_visual"] else "No"
            lines.append(
                f"| {label} | {row['attempt_count']:,} | {row['problems_attempted']} "
                f"| {_fmt_pct(row['first_try_rate'])} | {_fmt_float(row['avg_hints'])} "
                f"| {_fmt_pct(row['hint_usage_rate'])} | {_fmt_ms(row['median_duration_ms'])} |"
            )
        lines.append("")

    min_lesson = report["config"]["min_lesson_attempts"]
    lines.append(f"## Level 1–2 Lessons Ranked (n ≥ {min_lesson}, Hardest / Most Hints First)")
    lines.append("")
    lines.append(f"_Population: {pop_label}._")
    lines.append("")
    if report["l12_lessons_ranked"]:
        lines.append(
            "| # | Level | Domain | Lesson | Attempts (n) | Profiles | First-Try % | Avg Hints | Hint % | Median (ms) | Visual Coverage | Signal |"
        )
        lines.append("|---:|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|")
        for idx, l in enumerate(report["l12_lessons_ranked"], start=1):
            med_suffix = "" if l.get("exact_median") else "*"
            lines.append(
                f"| {idx} | L{l['level']} | `{l['domain']}` "
                f"| `{l['lesson_id']}` ({_md_escape(l['title'])}) "
                f"| {l['attempt_count']:,} | {_fmt_opt_int(l.get('unique_profiles'))} "
                f"| {_fmt_pct(l['first_try_rate'])} "
                f"| {_fmt_float(l['avg_hints'])} | {_fmt_pct(l['hint_usage_rate'])} "
                f"| {_fmt_ms(l['median_duration_ms'])}{med_suffix} "
                f"| {l['visual_problems']}/{l['total_problems']} ({_fmt_pct(l['visual_coverage'])}) "
                f"| {l['signal']} |"
            )
        lines.append("")
        lines.append(
            "_Signal rules (only applied when n ≥ "
            f"{min_lesson}): `low first-try` (<75%), `high hints` (≥0.50 avg hints), `low visual` (<50% visual coverage)._"
        )
    else:
        lines.append(
            f"No Level 1–2 lessons have reached ≥ {min_lesson} first-exposure attempts yet."
        )
    lines.append("")

    if report["l12_lessons_insufficient_data"]:
        lines.append(
            f"### Insufficient Data — Level 1–2 Lessons (0 < n < {min_lesson}; no action signals assigned)"
        )
        lines.append("")
        lines.append(
            "| Level | Domain | Lesson | Attempts (n) | Profiles | First-Try % | Avg Hints | Median (ms) | Visual Coverage |"
        )
        lines.append("|---:|---|---|---:|---:|---:|---:|---:|---:|")
        for l in report["l12_lessons_insufficient_data"]:
            med_suffix = "" if l.get("exact_median") else "*"
            lines.append(
                f"| L{l['level']} | `{l['domain']}` "
                f"| `{l['lesson_id']}` ({_md_escape(l['title'])}) "
                f"| {l['attempt_count']:,} | {_fmt_opt_int(l.get('unique_profiles'))} "
                f"| {_fmt_pct(l['first_try_rate'])} | {_fmt_float(l['avg_hints'])} "
                f"| {_fmt_ms(l['median_duration_ms'])}{med_suffix} "
                f"| {l['visual_problems']}/{l['total_problems']} ({_fmt_pct(l['visual_coverage'])}) |"
            )
        lines.append("")

    if report["l12_lessons_unattempted"]:
        n_un = len(report["l12_lessons_unattempted"])
        low_vis = [l for l in report["l12_lessons_unattempted"] if l["visual_coverage"] < 0.5]
        lines.append(
            f"### Unattempted Level 1–2 Lessons ({n_un} lessons; {len(low_vis)} with <50% visual coverage)"
        )
        lines.append("")
        lines.append("| Level | Domain | Lesson | Visual Coverage |")
        lines.append("|---:|---|---|---:|")
        for l in report["l12_lessons_unattempted"]:
            lines.append(
                f"| L{l['level']} | `{l['domain']}` | `{l['lesson_id']}` ({_md_escape(l['title'])}) "
                f"| {l['visual_problems']}/{l['total_problems']} ({_fmt_pct(l['visual_coverage'])}) |"
            )
        lines.append("")

    min_att = report["config"]["min_attempts"]
    lines.append(f"## Top Hardest Individual Problems (min attempts ≥ {min_att})")
    lines.append("")
    lines.append(f"_Population: {pop_label}._")
    lines.append("")
    if report["hardest_problems"]:
        lines.append(
            "| Problem ID | Level | Lesson / Challenge | Diff | Visual | Attempts (n) | First-Try % | Avg Hints | Median (ms) | Prompt |"
        )
        lines.append("|---|---:|---|---:|---|---:|---:|---:|---:|---|")
        for p in report["hardest_problems"]:
            container = p["lesson_id"] or p["challenge_id"] or "—"
            vis_str = p["visual_kind"] if p["has_visual"] else "no"
            lines.append(
                f"| `{p['problem_id']}` | L{p['level']} | `{container}` | D{p['difficulty']} "
                f"| {vis_str} | {p['attempt_count']:,} | {_fmt_pct(p['first_try_rate'])} "
                f"| {_fmt_float(p['avg_hints'])} | {_fmt_ms(p['median_duration_ms'])} "
                f"| {_md_escape(p['prompt'], max_len=60)} |"
            )
    else:
        lines.append(f"No problems meet the minimum attempt threshold (≥ {min_att}).")
    lines.append("")

    if report["unmapped_problem_ids"]:
        lines.append("## Unmapped / Legacy Problem IDs")
        lines.append("")
        shown = report["unmapped_problem_ids"][:20]
        extra = len(report["unmapped_problem_ids"]) - len(shown)
        ids_str = ", ".join(f"`{pid}`" for pid in shown)
        if extra > 0:
            ids_str += f", … (+{extra} more)"
        lines.append(f"Not present in current `content/`: {ids_str}")
        lines.append("")

    lines.append("## Methodology")
    lines.append("")
    lines.append(
        "- **Population split**: Snapshot and By Source summarize all recorded attempts (including any unmapped/legacy `problem_id`s). "
        "Curriculum difficulty tables and L1–L2 lesson rankings use each profile's **first exposure** per `(profile_id, problem_id)` "
        "(ordered by `created_at, id`) so Leitner `daily` reviews and repeat retries do not bias difficulty calibration."
    )
    lines.append(
        "- **First-try rate**: `(result = 'correct' AND first_try) / attempts`, matching `SUCCESS_SQL` in `src/routes.rs`."
    )
    lines.append(
        "- **Visual coverage**: counts problems with a non-null `visual` or `answer.type == 'choice_visual'` across check + practice problems."
    )
    lines.append(
        "- **Duration percentiles**: exact SQL `percentile_cont(0.5|0.9) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)` "
        "(excludes zero-duration rows and idle outliers > 30 minutes) for overall, source, lesson, and individual problems; "
        "entries marked `*` (level, difficulty, visual-vs-non-visual) are attempt-weighted medians of per-problem SQL medians."
    )
    lines.append("")
    return "\n".join(lines)


def parse_database_url_to_pg_env(
    database_url: str, base_env: dict[str, str] | None = None
) -> tuple[dict[str, str], list[str]]:
    """Build a subprocess env for `psql` so passwords stay out of argv.

    Sets `PGOPTIONS` with `default_transaction_read_only=on` and
    `statement_timeout=60s` (session-level safety guards, not an enforced DB
    role restriction).

    Returns (env, extra_psql_args).
    """
    env = dict(os.environ if base_env is None else base_env)
    existing_opts = env.get("PGOPTIONS", "").strip()
    required_opts = [
        "-c default_transaction_read_only=on",
        "-c statement_timeout=60s",
    ]
    opts_parts = [existing_opts] if existing_opts else []
    for opt in required_opts:
        if opt not in existing_opts:
            opts_parts.append(opt)
    env["PGOPTIONS"] = " ".join(opts_parts).strip()

    parsed = urlparse(database_url)
    if parsed.scheme in ("postgres", "postgresql"):
        for key in ("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE"):
            env.pop(key, None)
        if parsed.hostname:
            env["PGHOST"] = parsed.hostname
        if parsed.port is not None:
            env["PGPORT"] = str(parsed.port)
        if parsed.username is not None:
            env["PGUSER"] = unquote(parsed.username)
        if parsed.password is not None:
            env["PGPASSWORD"] = unquote(parsed.password)
        db_name = unquote(parsed.path.lstrip("/"))
        if db_name:
            env["PGDATABASE"] = db_name
        qs = parse_qs(parsed.query)
        if "sslmode" in qs and qs["sslmode"]:
            env["PGSSLMODE"] = qs["sslmode"][0]
        return env, []

    return env, [database_url]


def fetch_csv_from_database(database_url: str, sql_path: Path = DEFAULT_SQL_PATH) -> str:
    if not sql_path.is_file():
        raise FileNotFoundError(f"SQL query file not found: {sql_path}")
    env, extra_args = parse_database_url_to_pg_env(database_url)
    cmd = ["psql", "--csv", "-v", "ON_ERROR_STOP=1", "--no-psqlrc", *extra_args, "-f", str(sql_path)]
    try:
        proc = subprocess.run(
            cmd,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
    except FileNotFoundError as exc:
        raise RuntimeError(
            "`psql` is not installed locally. Install PostgreSQL client tools, "
            "or pipe CSV from remote `psql --csv` via `make health-query`."
        ) from exc

    if proc.returncode != 0:
        detail = proc.stderr.strip() or f"exit code {proc.returncode}"
        raise RuntimeError(f"psql query failed: {detail}")
    return proc.stdout


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Join Suugaku attempt health metrics with content/ metadata and print a Markdown or JSON report."
    )
    p.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Path to CSV/TSV file produced by scripts/attempt_health.sql (default: stdin).",
    )
    p.add_argument(
        "--database-url",
        default=None,
        help="Run scripts/attempt_health.sql directly against this PostgreSQL URL (read-only session).",
    )
    p.add_argument(
        "--from-db",
        action="store_true",
        help="Read DATABASE_URL from environment and query PostgreSQL directly (read-only session).",
    )
    p.add_argument(
        "--sql-file",
        type=Path,
        default=DEFAULT_SQL_PATH,
        help=f"Path to SQL query file when querying DB directly (default: {DEFAULT_SQL_PATH}).",
    )
    p.add_argument(
        "--content-dir",
        type=Path,
        default=DEFAULT_CONTENT_DIR,
        help=f"Path to content/ directory (default: {DEFAULT_CONTENT_DIR}).",
    )
    p.add_argument(
        "--delimiter",
        choices=("auto", "csv", "tsv"),
        default="auto",
        help="Input delimiter (default: auto-detect).",
    )
    p.add_argument(
        "--min-attempts",
        type=int,
        default=1,
        help="Minimum first-exposure attempts for a problem to appear in Top Hardest Problems (default: 1).",
    )
    p.add_argument(
        "--min-lesson-attempts",
        type=int,
        default=DEFAULT_MIN_LESSON_ATTEMPTS,
        help=(
            "Minimum first-exposure attempts for an L1–L2 lesson to be ranked and receive action signals; "
            f"lessons below this threshold appear in Insufficient Data (default: {DEFAULT_MIN_LESSON_ATTEMPTS})."
        ),
    )
    p.add_argument(
        "--top-problems",
        type=int,
        default=20,
        help="Max rows in Top Hardest Problems table (default: 20).",
    )
    p.add_argument(
        "--format",
        choices=("markdown", "json"),
        default="markdown",
        help="Output format (default: markdown).",
    )
    p.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Write report to this file instead of stdout.",
    )
    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    if args.min_attempts < 1:
        parser.error("--min-attempts must be >= 1")
    if args.min_lesson_attempts < 1:
        parser.error("--min-lesson-attempts must be >= 1")
    if args.top_problems < 1:
        parser.error("--top-problems must be >= 1")

    db_url = args.database_url
    if args.from_db and not db_url:
        db_url = os.environ.get("DATABASE_URL")
        if not db_url:
            parser.error("--from-db requires DATABASE_URL to be set in the environment")

    if db_url and args.input is not None:
        parser.error("Cannot combine --input with --database-url/--from-db")

    try:
        content = load_content_index(args.content_dir)
        if db_url:
            raw_text = fetch_csv_from_database(db_url, args.sql_file)
        elif args.input is not None:
            raw_text = args.input.read_text(encoding="utf-8")
        else:
            raw_text = sys.stdin.read()

        delim = None if args.delimiter == "auto" else args.delimiter
        rows = parse_health_rows(raw_text, delimiter=delim)
        report = build_report_data(
            rows,
            content,
            min_attempts=args.min_attempts,
            min_lesson_attempts=args.min_lesson_attempts,
            top_problems=args.top_problems,
        )
        if args.format == "json":
            rendered = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
        else:
            rendered = render_markdown(report)

        if args.output is not None:
            args.output.write_text(rendered, encoding="utf-8")
        else:
            sys.stdout.write(rendered)
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
