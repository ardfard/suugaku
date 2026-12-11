#!/usr/bin/env python3
"""Blind answer-key audit tooling (suugaku-wdo).

extract: write blind problem batches + a key file for independent re-solving.
compare: normalize solver answers against the keys and list mismatches.
"""

import argparse
import json
import sys
from fractions import Fraction
from pathlib import Path

FORBIDDEN_KEYS = frozenset({"correct", "value", "numerator", "denominator", "accept", "explanation", "hints"})


def _strip(obj):
    if isinstance(obj, dict):
        return {k: _strip(v) for k, v in obj.items() if k not in FORBIDDEN_KEYS}
    if isinstance(obj, list):
        return [_strip(v) for v in obj]
    return obj


def select_problems(content_dir: Path) -> list:
    content_dir = Path(content_dir)
    base = content_dir.parent
    selected = []
    for f in sorted((content_dir / "challenges").glob("*.json")):
        for p in json.loads(f.read_text(encoding="utf-8")).get("problems", []):
            selected.append({"file": f.relative_to(base).as_posix(), "problem": p})
    for f in sorted((content_dir / "lessons").glob("*.json")):
        for p in json.loads(f.read_text(encoding="utf-8")).get("practice", []):
            if p.get("difficulty") == 3:
                selected.append({"file": f.relative_to(base).as_posix(), "problem": p})
    selected.sort(key=lambda s: s["problem"]["id"])
    return selected


def blind_view(problem: dict) -> dict:
    answer = problem["answer"]
    view = {
        "id": problem["id"],
        "prompt": problem["prompt"],
        "visual": _strip(problem.get("visual")),
        "answer_type": answer["type"],
    }
    if "options" in answer:
        view["options"] = _strip(answer["options"])
    if "unit" in answer:
        view["unit"] = answer["unit"]
    return view


def make_batches(selected: list, max_size: int = 20) -> dict:
    batches = {}
    lesson_groups = {}
    for s in selected:
        path = Path(s["file"])
        if path.parent.name == "challenges":
            batches.setdefault(path.stem, []).append(blind_view(s["problem"]))
        else:
            lesson_groups.setdefault(s["file"], []).append(blind_view(s["problem"]))
    packs, current = [], []
    for file in sorted(lesson_groups):
        group = lesson_groups[file]
        if current and len(current) + len(group) > max_size:
            packs.append(current)
            current = []
        while len(group) > max_size:
            packs.append(group[:max_size])
            group = group[max_size:]
        current.extend(group)
    if current:
        packs.append(current)
    for i, pack in enumerate(packs, 1):
        batches[f"d3-{i:02d}"] = pack
    return batches


def _dump(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def extract(content_dir: Path, out_dir: Path) -> dict:
    out_dir = Path(out_dir)
    selected = select_problems(content_dir)
    batches = make_batches(selected)
    for bid, items in batches.items():
        _dump(out_dir / "batches" / f"{bid}.json", items)
    keys = {
        s["problem"]["id"]: {
            "file": s["file"],
            "answer": s["problem"]["answer"],
            "explanation": s["problem"].get("explanation"),
            "hints": s["problem"].get("hints", []),
            "prompt": s["problem"]["prompt"],
            "visual": s["problem"].get("visual"),
        }
        for s in selected
    }
    _dump(out_dir / "keys.json", keys)
    return {"problems": len(selected), "batches": len(batches)}


def _is_num(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def answers_match(key_answer: dict, solved) -> bool:
    if solved is None:
        return False
    kind = key_answer["type"]
    if kind in ("choice", "choice_visual"):
        return isinstance(solved, int) and not isinstance(solved, bool) and solved == key_answer["correct"]
    if kind == "number":
        return _is_num(solved) and float(solved) == float(key_answer["value"])
    if kind == "fraction":
        if not (isinstance(solved, list) and len(solved) == 2 and all(isinstance(v, int) and not isinstance(v, bool) for v in solved)):
            return False
        if solved[1] == 0:
            return False
        return Fraction(solved[0], solved[1]) == Fraction(key_answer["numerator"], key_answer["denominator"])
    return False


def load_solutions(solutions_dir: Path) -> dict:
    result = {}
    for solver_dir in sorted(p for p in Path(solutions_dir).iterdir() if p.is_dir()):
        entries = {}
        for f in sorted(solver_dir.glob("*.json")):
            for e in json.loads(f.read_text(encoding="utf-8")):
                entries[e["id"]] = e
        result[solver_dir.name] = entries
    return result


def compare(keys: dict, solutions: dict) -> dict:
    solvers = sorted(solutions)
    summary = {"total": len(keys), "all_agree": 0, "one_disagrees": 0, "all_disagree": 0, "missing": 0}
    mismatches = []
    for pid in sorted(keys):
        key = keys[pid]["answer"]
        entries = {s: solutions[s].get(pid) for s in solvers}
        if any(e is None for e in entries.values()):
            summary["missing"] += 1
        disagree = [s for s in solvers if entries[s] is None or not answers_match(key, entries[s].get("answer"))]
        if not disagree:
            summary["all_agree"] += 1
            continue
        if len(disagree) == len(solvers):
            summary["all_disagree"] += 1
        else:
            summary["one_disagrees"] += 1
        mismatches.append({"id": pid, "file": keys[pid]["file"], "key": key, "solutions": entries, "disagree": disagree})
    return {"summary": summary, "mismatches": mismatches}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("extract")
    ex.add_argument("--content", default="content")
    ex.add_argument("--out", default=".internal/audit")
    cmp_ = sub.add_parser("compare")
    cmp_.add_argument("--audit", default=".internal/audit")
    args = parser.parse_args(argv)
    if args.cmd == "extract":
        summary = extract(Path(args.content), Path(args.out))
        print(json.dumps(summary))
    if args.cmd == "compare":
        audit = Path(args.audit)
        keys = json.loads((audit / "keys.json").read_text(encoding="utf-8"))
        result = compare(keys, load_solutions(audit / "solutions"))
        _dump(audit / "mismatches.json", result)
        print(json.dumps(result["summary"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
