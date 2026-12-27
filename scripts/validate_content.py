#!/usr/bin/env python3
"""Validate Suugaku content files against the format in docs/DESIGN.md section 5.

Usage: python3 scripts/validate_content.py [content_dir]

Exits 0 when every file is valid, 1 otherwise. Standard library only.
"""

import json
import re
import sys
from pathlib import Path

COLORS = {"coral", "amber", "lime", "teal", "sky", "violet", "pink"}
COMPETITIONS = {
    "kangaroo-pre-ecolier", "kangaroo-ecolier", "kangaroo-benjamin", "kmnr", "sasmo",
    "hkimo", "seamo", "imso", "osn-sd",
}
MAX_LEVEL = 6
MAX_DISCUSSION_PROMPT_CHARS = 300
CHALLENGE_POINTS = {1, 3, 4, 5}
SLUG = r"[a-z0-9]+(?:-[a-z0-9]+)*"
SLUG_RE = re.compile(rf"^{SLUG}$")

DOMAIN_KEYS = {"id", "title", "color", "icon", "description"}
UNIT_KEYS = {"id", "domain", "level", "title", "description", "competitions", "lessons", "challenges"}
LESSON_KEYS = {"id", "unit", "title", "summary", "skills", "steps", "practice"}
LESSON_OPTIONAL = {"discussion_prompt"}
CHALLENGE_KEYS = {"id", "unit", "level", "title", "time_limit_minutes", "problems"}
SIMULASI_KEYS = {"id", "title", "description", "levels", "sections"}
SIMULASI_OPTIONAL = {"time_limit_minutes"}
SIMULASI_SECTION_KEYS = {"title", "points", "problem_ids"}
PROBLEM_REQUIRED = {"id", "prompt", "visual", "answer", "hints", "difficulty"}
PROBLEM_OPTIONAL = {"explanation", "source", "skill"}

# kind -> (required keys, optional keys)
VISUAL_KINDS = {
    "emoji_row": ({"items"}, set()),
    "emoji_grid": ({"rows"}, set()),
    "dots": ({"groups"}, set()),
    "ten_frame": ({"filled", "total"}, set()),
    "number_line": ({"from", "to", "marks", "jumps"}, set()),
    "base_ten": ({"tens", "ones"}, {"hundreds"}),
    "balance": ({"left", "right", "tilt"}, set()),
    "clock": ({"hour", "minute"}, set()),
    "coins": ({"items"}, set()),
    "table": ({"header", "rows"}, set()),
    "svg": ({"svg"}, set()),
}

# kind -> (required keys, optional keys)
ANSWER_TYPES = {
    "choice": ({"options", "correct"}, set()),
    "choice_visual": ({"options", "correct"}, set()),
    "number": ({"value"}, {"unit"}),
    "fraction": ({"numerator", "denominator"}, set()),
    "text": ({"accept"}, set()),
}

# Strictly polar binary option pairs exempt from the 3+ choice-options guideline.
BINARY_CHOICE_SETS = {
    frozenset({"ya", "tidak"}),
    frozenset({"benar", "salah"}),
    frozenset({"genap", "ganjil"}),
    frozenset({"bisa", "tidak bisa"}),
    frozenset({"mungkin", "tidak mungkin"}),
    frozenset({"ya, pasti", "tidak pasti"}),
    frozenset({"kiri", "kanan"}),
}

# Reviewed problems that are naturally two-way (direct 2-item comparisons or
# 2-symbol alternating patterns) and therefore intentionally use 2 options.
TWO_OPTION_OK = {
    # 2-item comparisons
    "siapa-paling-c1",
    "timbangan-c1",
    "timbangan-p01",
    "timbangan-p02",
    "uang-rupiah-c2",
    "panjang-berat-p01",
    "membandingkan-bilangan-c1",
    "jujur-dan-bohong-p02",
    # 2-symbol patterns
    "pola-dan-posisi-c1",
    "pola-dan-posisi-p01",
    "pola-dan-posisi-p03",
}

SPOILER_CUE_PATTERN = (
    r"(?:(?<![=!<>])=\s*|\b(?:adalah|jadi|jawabannya|hasilnya|sama\s+dengan)\b(?:\s*[:,]\s*|\s+))\$?"
)


class Ctx:
    def __init__(self):
        self.errors = []
        self.warnings = []
        self.problem_ids = {}
        self.problem_levels = {}
        self.stats = {"units": 0, "lessons": 0, "challenges": 0, "simulasi": 0, "problems": 0}

    def err(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"{where}: {msg}")


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def is_num(v):
    return (isinstance(v, (int, float))) and not isinstance(v, bool)


def nonempty_str(v):
    return isinstance(v, str) and v.strip() != ""


def check_keys(ctx, where, obj, required, optional=frozenset()):
    if not isinstance(obj, dict):
        ctx.err(where, "expected an object")
        return False
    missing = required - obj.keys()
    extra = obj.keys() - required - set(optional)
    if missing:
        ctx.err(where, f"missing keys {sorted(missing)}")
    if extra:
        ctx.err(where, f"unknown keys {sorted(extra)}")
    return not missing


def check_katex(ctx, where, s):
    """Unescaped dollar signs must pair up so KaTeX delimiters are balanced."""
    if not isinstance(s, str):
        return
    stripped = s.replace("\\$", "")
    if stripped.count("$") % 2 != 0:
        ctx.err(where, "unbalanced $ KaTeX delimiters")
    # \b, \f, \v, \t usually mean a KaTeX command like \frac lost its backslash escape.
    if any(c in s for c in "\b\f\v\t\r"):
        ctx.err(where, "control character in text (unescaped backslash in KaTeX?)")


def check_text(ctx, where, s):
    if not nonempty_str(s):
        ctx.err(where, "expected non-empty string")
        return
    check_katex(ctx, where, s)


def check_str_list(ctx, where, v, min_len=1, max_len=None):
    if not isinstance(v, list) or len(v) < min_len:
        ctx.err(where, f"expected list with at least {min_len} string(s)")
        return
    if max_len is not None and len(v) > max_len:
        ctx.err(where, f"expected at most {max_len} items, got {len(v)}")
    for i, s in enumerate(v):
        check_text(ctx, f"{where}[{i}]", s)


def check_int_list(ctx, where, v, allow_empty=True):
    if not isinstance(v, list) or (not allow_empty and not v):
        ctx.err(where, "expected list of integers")
        return
    for i, x in enumerate(v):
        if not is_int(x):
            ctx.err(f"{where}[{i}]", "expected integer")


SVG_SCRIPT_RE = re.compile(r"<\s*script", re.I)
SVG_ON_RE = re.compile(r"\son[a-z]+\s*=", re.I)
SVG_JS_RE = re.compile(r"javascript\s*:", re.I)
SVG_FOREIGN_RE = re.compile(r"<\s*foreignObject", re.I)


def check_visual(ctx, where, v):
    if v is None:
        return
    if not isinstance(v, dict) or "kind" not in v:
        ctx.err(where, "visual must be null or an object with 'kind'")
        return
    kind = v["kind"]
    if kind not in VISUAL_KINDS:
        ctx.err(where, f"unknown visual kind {kind!r}")
        return
    req, opt = VISUAL_KINDS[kind]
    if not check_keys(ctx, where, v, req | {"kind"}, opt):
        return
    if kind in ("emoji_row",):
        check_str_list(ctx, f"{where}.items", v["items"])
    elif kind == "emoji_grid":
        rows = v["rows"]
        if not isinstance(rows, list) or not rows:
            ctx.err(where, "rows must be a non-empty list")
        else:
            for i, r in enumerate(rows):
                if not isinstance(r, list) or not all(isinstance(c, str) for c in r):
                    ctx.err(f"{where}.rows[{i}]", "row must be a list of strings")
    elif kind == "dots":
        check_int_list(ctx, f"{where}.groups", v["groups"], allow_empty=False)
        if isinstance(v["groups"], list) and any(is_int(g) and g < 0 for g in v["groups"]):
            ctx.err(where, "dot groups must be >= 0")
    elif kind == "ten_frame":
        if v["total"] not in (10, 20) or not is_int(v["total"]):
            ctx.err(where, "total must be 10 or 20")
        elif not is_int(v["filled"]) or not 0 <= v["filled"] <= v["total"]:
            ctx.err(where, "filled must be an integer between 0 and total")
    elif kind == "number_line":
        if not is_int(v["from"]) or not is_int(v["to"]) or v["from"] >= v["to"]:
            ctx.err(where, "from/to must be integers with from < to")
        check_int_list(ctx, f"{where}.marks", v["marks"])
        jumps = v["jumps"]
        if not isinstance(jumps, list):
            ctx.err(where, "jumps must be a list")
        else:
            for i, j in enumerate(jumps):
                if not (isinstance(j, list) and len(j) == 2 and all(is_int(x) for x in j)):
                    ctx.err(f"{where}.jumps[{i}]", "jump must be [from, to] integers")
    elif kind == "base_ten":
        for k in ("hundreds", "tens", "ones"):
            if k in v and (not is_int(v[k]) or v[k] < 0):
                ctx.err(where, f"{k} must be a non-negative integer")
    elif kind == "balance":
        for side in ("left", "right"):
            if not isinstance(v[side], list) or not all(isinstance(x, str) for x in v[side]):
                ctx.err(where, f"{side} must be a list of strings")
        if v["tilt"] not in ("left", "right", "even"):
            ctx.err(where, "tilt must be left|right|even")
    elif kind == "clock":
        if not is_int(v["hour"]) or not 0 <= v["hour"] <= 23:
            ctx.err(where, "hour must be integer 0..23")
        if not is_int(v["minute"]) or not 0 <= v["minute"] <= 59:
            ctx.err(where, "minute must be integer 0..59")
    elif kind == "coins":
        check_int_list(ctx, f"{where}.items", v["items"], allow_empty=False)
    elif kind == "table":
        header = v["header"]
        if not isinstance(header, list) or not all(isinstance(h, str) for h in header):
            ctx.err(where, "header must be a list of strings")
            return
        rows = v["rows"]
        if not isinstance(rows, list) or not rows:
            ctx.err(where, "rows must be a non-empty list")
            return
        for i, r in enumerate(rows):
            if not isinstance(r, list) or not all(isinstance(c, str) for c in r):
                ctx.err(f"{where}.rows[{i}]", "row must be a list of strings")
            elif header and len(r) != len(header):
                ctx.err(f"{where}.rows[{i}]", "row length differs from header")
    elif kind == "svg":
        s = v["svg"]
        if not nonempty_str(s):
            ctx.err(where, "svg must be a non-empty string")
            return
        if not re.search(r"<svg\b[^>]*\bviewBox\s*=", s):
            ctx.err(where, "svg root must have a viewBox")
        if SVG_SCRIPT_RE.search(s):
            ctx.err(where, "svg must not contain <script>")
        if SVG_ON_RE.search(s):
            ctx.err(where, "svg must not contain on* event attributes")
        if SVG_JS_RE.search(s):
            ctx.err(where, "svg must not contain javascript: URLs")
        if SVG_FOREIGN_RE.search(s):
            ctx.err(where, "svg must not contain foreignObject")


def check_answer(ctx, where, a, pid=None):
    if not isinstance(a, dict) or "type" not in a:
        ctx.err(where, "answer must be an object with 'type'")
        return None
    t = a["type"]
    if t not in ANSWER_TYPES:
        ctx.err(where, f"unknown answer type {t!r}")
        return None
    req, opt = ANSWER_TYPES[t]
    if not check_keys(ctx, where, a, req | {"type"}, opt):
        return t
    if t in ("choice", "choice_visual"):
        opts = a["options"]
        if not isinstance(opts, list) or not 2 <= len(opts) <= 5:
            ctx.err(where, "options must be a list of 2..5 items")
            return t
        if t == "choice":
            for i, o in enumerate(opts):
                check_text(ctx, f"{where}.options[{i}]", o)
            if len(set(opts)) != len(opts):
                ctx.err(where, "duplicate options")
            if len(opts) < 3 and pid not in TWO_OPTION_OK:
                normalized = frozenset(o.strip().lower() for o in opts if isinstance(o, str))
                if normalized not in BINARY_CHOICE_SETS:
                    ctx.warn(
                        where,
                        f"only {len(opts)} choice options (guideline: prefer 3+ options unless strictly binary)",
                    )
        else:
            for i, o in enumerate(opts):
                if o is None:
                    ctx.err(f"{where}.options[{i}]", "visual option must not be null")
                else:
                    check_visual(ctx, f"{where}.options[{i}]", o)
            dumped = [json.dumps(o, sort_keys=True) for o in opts]
            if len(set(dumped)) != len(dumped):
                ctx.err(where, "duplicate visual options")
            if len(opts) < 3 and pid not in TWO_OPTION_OK:
                ctx.warn(
                    where,
                    f"only {len(opts)} visual choice options (guideline: prefer 3+ options unless strictly binary)",
                )
        c = a["correct"]
        if not is_int(c) or not 0 <= c < len(opts):
            ctx.err(where, f"correct index {c!r} out of range for {len(opts)} options")
    elif t == "number":
        if not is_num(a["value"]):
            ctx.err(where, "value must be a number")
        if "unit" in a and not nonempty_str(a["unit"]):
            ctx.err(where, "unit must be a non-empty string")
    elif t == "fraction":
        n, d = a["numerator"], a["denominator"]
        if not is_int(n) or not is_int(d) or d == 0:
            ctx.err(where, "numerator/denominator must be integers, denominator != 0")
    elif t == "text":
        check_str_list(ctx, f"{where}.accept", a["accept"])
    return t


def answer_spoiler_tokens(a):
    """Return canonical answer string forms to check for hint spoilers."""
    if not isinstance(a, dict):
        return []
    t = a.get("type")
    if t == "number":
        v = a.get("value")
        if not is_num(v):
            return []
        if isinstance(v, float) and v.is_integer():
            iv = int(v)
            s = str(iv)
        elif isinstance(v, int):
            iv = v
            s = str(v)
        else:
            iv = None
            s = str(v)
        tokens = [s]
        if "." in s:
            tokens.append(s.replace(".", ","))
        if iv is not None and abs(iv) >= 1000:
            tokens.append(f"{iv:,}".replace(",", "."))
        return tokens
    if t == "choice":
        opts = a.get("options")
        c = a.get("correct")
        if isinstance(opts, list) and is_int(c) and 0 <= c < len(opts) and nonempty_str(opts[c]):
            return [opts[c].strip()]
        return []
    if t == "fraction":
        n, d = a.get("numerator"), a.get("denominator")
        if is_int(n) and is_int(d) and d != 0:
            return [f"{n}/{d}", rf"\frac{{{n}}}{{{d}}}"]
        return []
    if t == "text":
        accept = a.get("accept")
        if isinstance(accept, list):
            return [s.strip() for s in accept if nonempty_str(s)]
        return []
    return []


def check_hint_spoilers(ctx, where, answer, hints):
    if not isinstance(hints, list):
        return
    tokens = answer_spoiler_tokens(answer)
    if not tokens:
        return
    patterns = []
    for tok in tokens:
        esc = re.escape(tok)
        if re.search(r"[0-9]$", tok):
            right = r"(?![0-9A-Za-z_]|[.,/][0-9])"
        elif re.search(r"[A-Za-z_]$", tok):
            right = r"(?![0-9A-Za-z_])"
        else:
            right = ""
        patterns.append((tok, re.compile(SPOILER_CUE_PATTERN + esc + right, re.I)))
    for i, h in enumerate(hints):
        if not isinstance(h, str):
            continue
        for tok, pat in patterns:
            m = pat.search(h)
            if m:
                ctx.warn(
                    f"{where}[{i}]",
                    f"hint may reveal answer {tok!r} (matched {m.group(0)!r})",
                )
                break


def check_problem(ctx, where, p, owner, in_challenge=False, level=None, lesson_skills=None):
    opt = PROBLEM_OPTIONAL | ({"points"} if in_challenge else set())
    req = PROBLEM_REQUIRED | ({"points"} if in_challenge else set())
    if not check_keys(ctx, where, p, req, opt):
        return
    pid = p["id"]
    if not isinstance(pid, str) or not SLUG_RE.match(pid):
        ctx.err(where, f"invalid problem id {pid!r}")
    elif pid in ctx.problem_ids:
        ctx.err(where, f"duplicate problem id {pid!r} (also in {ctx.problem_ids[pid]})")
    else:
        ctx.problem_ids[pid] = owner
        if is_int(level):
            ctx.problem_levels[pid] = level
    where = f"{where}<{pid}>"
    ctx.stats["problems"] += 1
    check_text(ctx, f"{where}.prompt", p["prompt"])
    check_visual(ctx, f"{where}.visual", p["visual"])
    check_answer(ctx, f"{where}.answer", p["answer"], pid=pid)
    check_str_list(ctx, f"{where}.hints", p["hints"], min_len=1, max_len=3)
    check_hint_spoilers(ctx, f"{where}.hints", p["answer"], p["hints"])
    if "explanation" not in p:
        ctx.err(where, "missing explanation")
    else:
        check_text(ctx, f"{where}.explanation", p["explanation"])
    if not is_int(p["difficulty"]) or p["difficulty"] not in (1, 2, 3):
        ctx.err(where, "difficulty must be 1, 2 or 3")
    if "source" in p and p["source"] is not None and not nonempty_str(p["source"]):
        ctx.err(where, "source must be null or a non-empty string")
    if "skill" in p and p["skill"] is not None:
        sk = p["skill"]
        if not isinstance(sk, str) or not SLUG_RE.match(sk):
            ctx.err(f"{where}.skill", "skill must be null or a lowercase slug")
        elif lesson_skills is not None and sk not in lesson_skills:
            ctx.err(f"{where}.skill", f"skill {sk!r} is not listed in lesson skills")
    if in_challenge and p.get("points") not in CHALLENGE_POINTS:
        ctx.err(where, f"points must be one of {sorted(CHALLENGE_POINTS)}")


def check_discussion_prompt(ctx, where, value):
    if value is None:
        return
    check_text(ctx, where, value)
    if isinstance(value, str) and len(value.strip()) > MAX_DISCUSSION_PROMPT_CHARS:
        ctx.err(where, f"must be at most {MAX_DISCUSSION_PROMPT_CHARS} characters")


def check_step(ctx, where, s, owner, level=None, lesson_skills=None):
    if not isinstance(s, dict) or "type" not in s:
        ctx.err(where, "step must be an object with 'type'")
        return
    t = s["type"]
    if t == "explain":
        if check_keys(ctx, where, s, {"type", "text"}, {"visual"}):
            check_text(ctx, f"{where}.text", s["text"])
            check_visual(ctx, f"{where}.visual", s.get("visual"))
    elif t == "example":
        if check_keys(ctx, where, s, {"type", "problem", "solution"}, {"visual"}):
            check_text(ctx, f"{where}.problem", s["problem"])
            check_visual(ctx, f"{where}.visual", s.get("visual"))
            check_str_list(ctx, f"{where}.solution", s["solution"])
    elif t == "check":
        if check_keys(ctx, where, s, {"type", "problem"}):
            check_problem(ctx, f"{where}.problem", s["problem"], owner, level=level, lesson_skills=lesson_skills)
    else:
        ctx.err(where, f"unknown step type {t!r}")


def check_simulasi(ctx, where, stem, sim, seen_challenges):
    if not check_keys(ctx, where, sim, SIMULASI_KEYS, SIMULASI_OPTIONAL):
        return
    ctx.stats["simulasi"] += 1
    sid = sim["id"]
    if sid != stem:
        ctx.err(where, f"id {sid!r} does not match file name")
    if not isinstance(sid, str) or not SLUG_RE.match(sid):
        ctx.err(where, f"invalid simulasi id {sid!r}")
    if sid in seen_challenges:
        ctx.err(where, f"simulasi id {sid!r} collides with challenge {sid!r}")
    check_text(ctx, f"{where}.title", sim["title"])
    check_text(ctx, f"{where}.description", sim["description"])
    levels = sim["levels"]
    valid_level_set = None
    if not isinstance(levels, list) or not levels:
        ctx.err(f"{where}.levels", "must be a non-empty list of integers 1..6")
    else:
        valid_lvls = True
        for i, lvl in enumerate(levels):
            if not is_int(lvl) or not 1 <= lvl <= MAX_LEVEL:
                ctx.err(f"{where}.levels[{i}]", f"level must be integer 1..{MAX_LEVEL}")
                valid_lvls = False
        if valid_lvls:
            if any(levels[i] >= levels[i + 1] for i in range(len(levels) - 1)):
                ctx.err(f"{where}.levels", "levels must be sorted and unique")
            valid_level_set = set(levels)
    tl = sim.get("time_limit_minutes")
    if tl is not None and (not is_int(tl) or tl <= 0):
        ctx.err(where, "time_limit_minutes must be null or a positive integer")
    sections = sim["sections"]
    if not isinstance(sections, list) or not sections:
        ctx.err(f"{where}.sections", "sections must be a non-empty list")
        return
    seen_probs = set()
    for si, sec in enumerate(sections):
        sw = f"{where}.sections[{si}]"
        if not check_keys(ctx, sw, sec, SIMULASI_SECTION_KEYS):
            continue
        check_text(ctx, f"{sw}.title", sec["title"])
        pts = sec["points"]
        if not is_int(pts) or pts <= 0:
            ctx.err(f"{sw}.points", "points must be a positive integer")
        pids = sec["problem_ids"]
        if not isinstance(pids, list) or not pids:
            ctx.err(f"{sw}.problem_ids", "problem_ids must be a non-empty list")
            continue
        for pi, pid in enumerate(pids):
            pw = f"{sw}.problem_ids[{pi}]"
            if not isinstance(pid, str):
                ctx.err(pw, "problem id must be a string")
            elif pid not in ctx.problem_ids:
                ctx.err(pw, f"unknown problem id {pid!r}")
            elif pid in seen_probs:
                ctx.err(pw, f"duplicate problem id {pid!r} in simulasi")
            else:
                seen_probs.add(pid)
                prob_level = ctx.problem_levels.get(pid)
                if valid_level_set is not None and prob_level is not None and prob_level not in valid_level_set:
                    ctx.warn(
                        pw,
                        f"problem {pid!r} is level {prob_level}, outside simulasi levels {levels}",
                    )


def load(ctx, path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        ctx.err(str(path), "file not found")
    except json.JSONDecodeError as e:
        ctx.err(str(path), f"invalid JSON: {e}")
    return None


def validate(root: Path) -> Ctx:
    ctx = Ctx()
    cur = load(ctx, root / "curriculum.json")
    if cur is None:
        return ctx
    if not check_keys(ctx, "curriculum.json", cur, {"domains", "units"}):
        return ctx

    domains = {}
    for i, d in enumerate(cur["domains"]):
        w = f"curriculum.json.domains[{i}]"
        if not check_keys(ctx, w, d, DOMAIN_KEYS):
            continue
        if not isinstance(d["id"], str) or not SLUG_RE.match(d["id"]):
            ctx.err(w, f"invalid domain id {d['id']!r}")
        if d["id"] in domains:
            ctx.err(w, f"duplicate domain id {d['id']!r}")
        domains[d["id"]] = d
        if d["color"] not in COLORS:
            ctx.err(w, f"color {d['color']!r} not in {sorted(COLORS)}")
        for k in ("title", "icon", "description"):
            check_text(ctx, f"{w}.{k}", d[k])

    unit_ids = cur["units"]
    if not isinstance(unit_ids, list):
        ctx.err("curriculum.json", "units must be a list")
        return ctx
    if len(set(unit_ids)) != len(unit_ids):
        ctx.err("curriculum.json", "duplicate unit ids in units")

    seen_lessons, seen_challenges = {}, {}
    for uid in unit_ids:
        uw = f"units/{uid}.json"
        u = load(ctx, root / "units" / f"{uid}.json")
        if u is None or not check_keys(ctx, uw, u, UNIT_KEYS):
            continue
        ctx.stats["units"] += 1
        if u["id"] != uid:
            ctx.err(uw, f"id {u['id']!r} does not match file name")
        if u["domain"] not in domains:
            ctx.err(uw, f"unknown domain {u['domain']!r}")
        lvl = u["level"]
        if not is_int(lvl) or not 1 <= lvl <= MAX_LEVEL:
            ctx.err(uw, f"level must be integer 1..{MAX_LEVEL}")
        if not re.match(rf"^{re.escape(str(u['domain']))}-l{lvl}-{SLUG}$", uid):
            ctx.err(uw, "unit id must follow <domain>-l<level>-<slug>")
        check_text(ctx, f"{uw}.title", u["title"])
        check_text(ctx, f"{uw}.description", u["description"])
        comps = u["competitions"]
        if not isinstance(comps, list):
            ctx.err(uw, "competitions must be a list")
        else:
            for c in comps:
                if c not in COMPETITIONS:
                    ctx.err(uw, f"unknown competition {c!r}")
        if not isinstance(u["lessons"], list) or not u["lessons"]:
            ctx.err(uw, "lessons must be a non-empty list")
            u["lessons"] = []
        if not isinstance(u["challenges"], list):
            ctx.err(uw, "challenges must be a list")
            u["challenges"] = []

        for lid in u["lessons"]:
            lw = f"lessons/{lid}.json"
            if lid in seen_lessons:
                ctx.err(uw, f"lesson {lid!r} already used by {seen_lessons[lid]}")
                continue
            seen_lessons[lid] = uid
            lesson = load(ctx, root / "lessons" / f"{lid}.json")
            if lesson is None or not check_keys(ctx, lw, lesson, LESSON_KEYS, LESSON_OPTIONAL):
                continue
            ctx.stats["lessons"] += 1
            if lesson["id"] != lid:
                ctx.err(lw, f"id {lesson['id']!r} does not match file name")
            if not SLUG_RE.match(lid):
                ctx.err(lw, "lesson id must be a lowercase slug")
            if lesson["unit"] != uid:
                ctx.err(lw, f"unit backref {lesson['unit']!r} != {uid!r}")
            check_text(ctx, f"{lw}.title", lesson["title"])
            check_text(ctx, f"{lw}.summary", lesson["summary"])
            if "discussion_prompt" in lesson:
                check_discussion_prompt(ctx, f"{lw}.discussion_prompt", lesson["discussion_prompt"])
            check_str_list(ctx, f"{lw}.skills", lesson["skills"])
            lesson_skills = (
                set(lesson["skills"])
                if isinstance(lesson["skills"], list) and all(isinstance(x, str) for x in lesson["skills"])
                else None
            )
            steps = lesson["steps"]
            if not isinstance(steps, list) or not 3 <= len(steps) <= 8:
                ctx.err(lw, "steps must be a list of 3..8 steps")
                steps = steps if isinstance(steps, list) else []
            for i, s in enumerate(steps):
                check_step(ctx, f"{lw}.steps[{i}]", s, lw, level=lvl, lesson_skills=lesson_skills)
            practice = lesson["practice"]
            if not isinstance(practice, list) or not practice:
                ctx.err(lw, "practice must be a non-empty list")
                practice = []
            for i, p in enumerate(practice):
                check_problem(ctx, f"{lw}.practice[{i}]", p, lw, level=lvl, lesson_skills=lesson_skills)

        for cid in u["challenges"]:
            cw = f"challenges/{cid}.json"
            if cid in seen_challenges:
                ctx.err(uw, f"challenge {cid!r} already used by {seen_challenges[cid]}")
                continue
            seen_challenges[cid] = uid
            ch = load(ctx, root / "challenges" / f"{cid}.json")
            if ch is None or not check_keys(ctx, cw, ch, CHALLENGE_KEYS):
                continue
            ctx.stats["challenges"] += 1
            if ch["id"] != cid:
                ctx.err(cw, f"id {ch['id']!r} does not match file name")
            if ch["unit"] != uid:
                ctx.err(cw, f"unit backref {ch['unit']!r} != {uid!r}")
            if ch["level"] != lvl:
                ctx.err(cw, f"level {ch['level']!r} != unit level {lvl!r}")
            check_text(ctx, f"{cw}.title", ch["title"])
            tl = ch["time_limit_minutes"]
            if tl is not None and (not is_int(tl) or tl <= 0):
                ctx.err(cw, "time_limit_minutes must be null or a positive integer")
            probs = ch["problems"]
            if not isinstance(probs, list) or not probs:
                ctx.err(cw, "problems must be a non-empty list")
                probs = []
            for i, p in enumerate(probs):
                check_problem(ctx, f"{cw}.problems[{i}]", p, cw, in_challenge=True, level=ch["level"])

    # Simulasi (optional mixed-domain sets referencing existing problems).
    all_challenge_ids = set(seen_challenges)
    ch_dir = root / "challenges"
    if ch_dir.is_dir():
        for cf in ch_dir.glob("*.json"):
            all_challenge_ids.add(cf.stem)
    sim_dir = root / "simulasi"
    if sim_dir.is_dir():
        for f in sorted(sim_dir.glob("*.json")):
            sw = f"simulasi/{f.name}"
            sim = load(ctx, f)
            if sim is not None:
                check_simulasi(ctx, sw, f.stem, sim, all_challenge_ids)

    # Orphan files: present on disk but unreachable from curriculum.json.
    for sub, seen in (("units", set(unit_ids)), ("lessons", seen_lessons), ("challenges", seen_challenges)):
        d = root / sub
        if d.is_dir():
            for f in sorted(d.glob("*.json")):
                if f.stem not in seen:
                    ctx.err(f"{sub}/{f.name}", "not referenced (orphan file)")
    return ctx


def main():
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "content"
    ctx = validate(root)
    for w in ctx.warnings:
        print(f"WARN {w}")
    for e in ctx.errors:
        print(f"ERROR {e}")
    s = ctx.stats
    print(f"{s['units']} units, {s['lessons']} lessons, {s['challenges']} challenges, "
          f"{s['simulasi']} simulasi, {s['problems']} problems; "
          f"{len(ctx.errors)} error(s), {len(ctx.warnings)} warning(s)")
    sys.exit(1 if ctx.errors else 0)


if __name__ == "__main__":
    main()
