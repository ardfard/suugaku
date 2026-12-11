#!/usr/bin/env python3
"""Blind answer-key audit tooling (suugaku-wdo).

extract: write blind problem batches + a key file for independent re-solving.
compare: normalize solver answers against the keys and list mismatches.
"""

import argparse
import json
import sys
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


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("extract")
    ex.add_argument("--content", default="content")
    ex.add_argument("--out", default=".internal/audit")
    args = parser.parse_args(argv)
    if args.cmd == "extract":
        summary = extract(Path(args.content), Path(args.out))
        print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
