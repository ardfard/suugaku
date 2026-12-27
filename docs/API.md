# Suugaku API

JSON over HTTP. Everything is under `/api` except `/healthz` and `/readyz`. Any other GET path serves the SPA (`frontend/dist/index.html`, or a placeholder page if the frontend has not been built).

## Conventions

- **Errors** always look like `{"error": "<Indonesian message>", "code": "<machine code>"}`.

  | status | code | meaning |
  |---|---|---|
  | 400 | `bad_request` | validation failed |
  | 400 | `invalid_email` | email is not `x@y.z`-shaped or longer than 254 characters |
  | 400 | `weak_password` | password shorter than 8 or longer than 128 characters |
  | 401 | `unauthenticated` | no valid account session (any `/api` route except register, login, config) |
  | 401 | `invalid_credentials` | login: wrong email or password (one message for both) |
  | 401 | `no_profile` | student endpoint called without a selected profile of this account |
  | 403 | `invalid_credentials` | password change: `current_password` is wrong |
  | 403 | `registration_closed` | `REGISTRATION=closed` |
  | 403 | `bad_origin` | production only: non-GET request whose `Origin` is not in `ALLOWED_ORIGINS` |
  | 403 | `parent_locked` | parent endpoint called while a PIN is set and the parent session is not unlocked |
  | 403 | `wrong_pin` | wrong PIN on unlock or PIN change |
  | 404 | `not_found` | unknown profile (or one owned by another account), unit, lesson, challenge, simulasi, or endpoint |
  | 405 | `method_not_allowed` | |
  | 409 | `email_taken` | register: email already has an account |
  | 415 | `bad_request` | body is not `Content-Type: application/json` |
  | 422 | `bad_request` | JSON body has missing or mistyped fields |
  | 429 | `rate_limited` | 5 wrong PINs in a row (wait 60 s); >10 login/register attempts per minute per IP; 5 failed passwords per 15 minutes per email |
  | 500 | `internal` | |

  Gates are checked in this order: account session (`unauthenticated`) → profile (`no_profile`) → parent (`parent_locked`).
- **Cookies** (HttpOnly, SameSite=Lax, Path=/, `Secure` when `COOKIE_SECURE`). The browser handles them, so the client never reads them.
  - `suugaku_session`: random 32-byte account session token (30 days, `SESSION_TTL_DAYS`). The server stores only its SHA-256. The expiry slides forward when the session is used (written at most once per hour; the cookie is re-sent then).
  - `suugaku_profile`: the selected profile id (1 year). Ignored unless the profile belongs to the logged-in account.
  - `suugaku_parent`: HMAC-signed parent session (12 hours), bound to the account. It becomes invalid when the PIN changes.
- **Accounts**: one account per family (the parent). Profiles, progress, reports and the parent PIN all belong to an account; nothing from another account is visible.
- **CSRF**: SameSite=Lax cookies, JSON-only bodies, and in production (`APP_ENV=production`) non-GET requests with an `Origin` header outside `ALLOWED_ORIGINS` are rejected.
- **Student endpoints** need a session and `suugaku_profile`: `/me`, `/stickers`, `/curriculum`, `/units/*`, `/lessons/*`, `/challenges/*`, `/simulasi*`, `/daily`, `/attempts`, `/reports`.
- **Parent endpoints** (`POST/PATCH/DELETE /profiles`, `/parent/report/*`, `/parent/reports*`, `/parent/challenges*`) are open while no PIN is set. Once a PIN is set, they need an unlocked parent session.
- **Dates** are `"YYYY-MM-DD"` in local time (`TZ_OFFSET_MINUTES`, default WIB +07:00). Timestamps are RFC 3339 UTC.
- `stage` is one of `"sd-awal" | "sd-akhir"` and is derived from level or grade (1–3, 4–6).
- `mastery` is a float from 0 to 1 rounded to 3 decimals: the mean of stars/3 over the lessons involved, where unstarted lessons count as 0.
- **Content objects** (lesson, step, Problem, Visual, Answer) are serialized exactly as in DESIGN.md §5. Optional fields that are absent come back as `null` (`visual`, `explanation`, `source`). `answer.value` for `number` is a JSON number and may be rendered as `3.0`. The answer key is included, because grading happens on the client.

`Profile` = `{"id": uuid, "name": string, "avatar": string, "grade": 1..6}`

---

## Ops

### `GET /healthz`
Liveness: `200 {"status": "ok"}` while the process serves requests. Does not touch the database.

### `GET /readyz`
Readiness: `200 {"status": "ok"}`, or `503 {"status": "error"}` when the database is unreachable. `deploy/deploy.sh` gates on this.

Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and a same-origin `Content-Security-Policy` (inline styles allowed for KaTeX and inline SVG).

## Account (`/api/auth`)

`User` = `{"id": uuid, "email": string}`. Emails are trimmed and lowercased.

### `GET /api/auth/config` (public)
`200 {"registration_open": bool}`.

### `POST /api/auth/register` (public)
Body `{"email": string, "password": string (8–128 chars)}` → `201 {"user": User}`, sets `suugaku_session` and clears `suugaku_profile` / `suugaku_parent`.
Errors: `400 invalid_email`, `400 weak_password`, `403 registration_closed`, `409 email_taken`, `429 rate_limited`.

### `POST /api/auth/login` (public)
Body `{"email", "password"}` → `200 {"user": User}`, sets `suugaku_session` and clears `suugaku_profile` / `suugaku_parent`.
Errors: `401 invalid_credentials` (same for unknown email and wrong password), `429 rate_limited`.

### `POST /api/auth/logout`
→ `204`. Deletes the session and clears `suugaku_session`, `suugaku_profile` and `suugaku_parent`.

### `GET /api/auth/me`
`200 {"user": User, "registration_open": bool}`, or `401 unauthenticated`.

### `POST /api/auth/password`
Body `{"current_password", "new_password"}` → `204`. All other sessions of the account are revoked; this one stays.
Errors: `400 weak_password`, `403 invalid_credentials`, `429 rate_limited`.

## Profiles & session

### `GET /api/profiles`
`200 [Profile, ...]` of this account, oldest first. Used by the profile picker; no PIN needed.

### `POST /api/profiles` (parent)
Body `{"name": string (1–40), "avatar": string (1–64), "grade": 1..6}` → `201 Profile`. A grade outside 1–6 is `400 bad_request` ("Kelas harus antara 1 dan 6 (SD).").

### `PATCH /api/profiles/{id}` (parent)
Body `{"name"?, "avatar"?, "grade"?}` → `200 Profile`.

### `DELETE /api/profiles/{id}` (parent)
→ `204`. Deletes all of the profile's progress.

### `POST /api/session`
Body `{"profile_id": uuid}` → `200 Profile` and sets `suugaku_profile`. Returns `404` for an unknown profile or one of another account.

### `DELETE /api/session`
→ `204` and clears the cookie.

## Student

### `GET /api/me`
```json
{
  "profile": Profile,
  "stage": "sd-awal",
  "streak": 3,
  "active_today": true,
  "stars_total": 9,
  "due_reviews": 2,
  "stickers_earned": 3,
  "stickers_total": 13,
  "last_lesson": null | {
    "id": "pola-gambar-berulang", "title": "Pola Berulang",
    "unit_id": "pola-l1-pola-gambar", "unit_title": "Pola Gambar",
    "domain": "pola", "level": 1, "stage": "sd-awal",
    "stars": 0, "completed": false
  }
}
```
- `streak` counts consecutive active days. It ends today, or yesterday if there is no activity yet today.
- `stars_total` = lesson stars + challenge stars + simulasi stars.
- `stickers_earned` / `stickers_total` summarize the deterministic effort & mastery sticker album (`GET /api/stickers`).
- `last_lesson` is the lesson with the most recent attempt or completion.

### `GET /api/stickers`
```json
{
  "stickers": [{
    "id": "pantang-menyerah-1",
    "title": "Pantang Menyerah",
    "description": "Kamu berhasil menjawab benar setelah sempat salah sekali.",
    "emoji": "🌱",
    "category": "effort",
    "earned": true,
    "progress": 1,
    "target": 1
  }],
  "earned_count": 3,
  "total_count": 13
}
```
- `category` is `"effort"` (Ketekunan: perseverance comebacks on distinct problems after mistakes, hint-assisted solves, total attempts) or `"mastery"` (Penguasaan: lessons completed, units mastered with all lessons completed and mean stars ≥ 2, 3-star lessons, math domains explored including dynamic all-domains milestone, unit challenges, and simulasi).
- Stickers are computed deterministically on read from `attempts`, `lesson_progress`, and `challenge_progress` (no separate unlock table; existing profiles receive earned stickers retroactively). Comebacks count distinct `problem_id`s so repeating the same problem can only count once.
- `progress` is clamped to `target` (`0 <= progress <= target`, `earned = progress >= target`).
- Stickers are **never** awarded for streaks, daily logins, or answer speed (DESIGN.md §2).

### `GET /api/curriculum`
```json
{
  "domains": [{"id", "title", "color", "icon", "description"}],
  "units": [{
    "id", "domain", "level", "stage", "title", "description", "competitions": [string],
    "lesson_count", "challenge_count", "lessons_completed",
    "mastery": 0.833, "stars": 5, "max_stars": 6
  }]
}
```
Units come in `curriculum.json` order.

### `GET /api/units/{id}`
```json
{
  "id", "domain", "domain_title", "color", "level", "stage", "title", "description",
  "competitions": [string], "mastery", "stars", "max_stars", "lessons_completed",
  "lessons": [{
    "id", "title", "summary", "skills": [string], "step_count", "practice_count",
    "stars": 0..3, "completed": bool, "best_correct": int|null, "total": int|null
  }],
  "challenges": [{
    "id", "title", "level", "time_limit_minutes": int|null, "problem_count", "max_score",
    "stars": 0..3, "completed": bool, "best_score": int|null
  }]
}
```

### `GET /api/lessons/{id}`
This is the full lesson JSON from §5 (`id, unit, title, summary, skills, discussion_prompt?, steps, practice` — `discussion_prompt` is omitted when not set), plus these fields:
`"level", "stage", "domain", "unit_title", "stars": 0..3, "completed": bool`.

### `GET /api/challenges/{id}`
This is the full challenge JSON (`id, unit, level, title, time_limit_minutes, problems: [Problem + "points"]`), plus these fields:
`"stage", "domain", "unit_title", "max_score" (sum of points), "stars", "completed", "best_score": int|null`.

### `GET /api/simulasi`
`200 [SimulasiSummary, ...]` ordered by level range then `id`:
```json
[{
  "id": "kangaroo-pre-ecolier-1",
  "title": "Simulasi Kangaroo Pre-Ecolier 1",
  "description": "...",
  "levels": [1, 2],
  "stage": "sd-awal",
  "time_limit_minutes": null,
  "problem_count": 18,
  "max_points": 72,
  "sections": [{"title": "Bagian A · 3 Poin", "points": 3, "problem_count": 6}],
  "stars": 0, "completed": false, "best_score": null, "best_total": null, "completed_at": null
}]
```

### `GET /api/simulasi/{id}`
Returns the simulasi metadata + progress (`stars`, `completed`, `best_score`, `best_total`, `completed_at`) and `sections`:
```json
{
  "id", "title", "description", "levels", "stage", "time_limit_minutes",
  "problem_count", "max_points", "stars", "completed", "best_score", "best_total", "completed_at",
  "sections": [{
    "title", "points",
    "problems": [ Problem + {
      "points", "lesson_id": string|null, "challenge_id": string|null,
      "unit_id", "domain", "level", "stage"
    } ]
  }]
}
```
Problems are resolved from the canonical `ProblemEntry` index so unit ownership, mastery attribution, and Leitner reviews stay intact.

### `GET /api/daily`
```json
{
  "size": 10,
  "review_count": 1, "new_count": 8, "refresh_count": 1,
  "problems": [ Problem + {
    "lesson_id": string|null, "challenge_id": string|null, "unit_id", "domain",
    "level", "stage", "reason": "review"|"new"|"refresh", "box": 1..4|null,
    "review_problem_id": string|null
  } ]
}
```
The queue has `size` problems (always 10). It is filled in this order and may be shorter, or empty if no lesson has been started:
1. **review**: Leitner items due today or earlier, oldest due date first, then lowest box. Challenge problems can appear here.
   - On boxes **2** and **4**, a due lesson problem is substituted with an eligible `practice` sibling (not already in `review_items` or already chosen today) to test skill transfer instead of repeating identical numbers. `review_problem_id` carries the original due problem's id on substituted items (`null` otherwise). Boxes **1** and **3** and challenge problems keep the original problem.
   - A candidate is eligible only when its effective skill matches the original's (`problem.skill` if set, otherwise the lesson's sole skill when `lesson.skills.len() == 1`; untagged problems in multi-skill lessons do not substitute) and `|cand.difficulty - orig.difficulty| <= 1`.
   - Eligible candidates are ranked by: same lesson first (else another started lesson with the same level, domain, and skill), smallest difficulty distance, unattempted before oldest local attempt date, earliest attempt timestamp, lesson index, and id. If no eligible sibling exists, the original problem is returned with `review_problem_id: null`.
2. **new**: practice problems never attempted (and not already chosen as a review substitute), taken from lessons the student has started. The queue alternates between lessons, starting with the most recently active one.
3. **refresh**: practice problems from started lessons that were already attempted but are not scheduled in Leitner, least recently attempted first.

Check-step problems are never offered as new or refresh. They only appear as reviews after a miss.

### `POST /api/attempts`
Body:
```json
{"problem_id": "...", "lesson_id"?: "...", "unit_id"?: "...",
 "source": "lesson"|"practice"|"daily"|"challenge"|"simulasi",
 "result": "correct"|"incorrect",
 "first_try": bool, "hints_used"?: int, "duration_ms"?: int,
 "response"?: {"tries": [StoredResponse, ...]},
 "review_problem_id"?: "..." | null}
```
→ `201`
```json
{"id": 123, "outcome": "success"|"failure",
 "review": null | {"box": 1..4, "due_on": "YYYY-MM-DD"},
 "graduated": false}
```
- Send **one attempt per problem shown**, with the final result. If the first answer was wrong and the retry was right, send `result: "correct", first_try: false`.
- `response` is an optional JSON object (or `null`) matching `{"tries": [StoredResponse, ...]}` (1–5 tries, each string ≤ 128 chars, serialized ≤ 2048 bytes), e.g. `{"tries": [{"type": "number", "value": "31"}, {"type": "number", "value": "13"}]}`. If `response` is malformed or oversized, the server logs a warning and stores `NULL` rather than rejecting the attempt.
- The server takes `lesson_id` and `unit_id` from the content. The client values are only used when the content has none.
- When `GET /api/daily` returns a substituted review item (`review_problem_id` non-null), the client must forward `review_problem_id` here. The `attempts` row is recorded under the solved sibling (`problem_id`, with its own `lesson_id` and `unit_id`), while the Leitner transition below is applied to `review_problem_id`'s `review_items` row (preserving that original item's `lesson_id`). If `review_problem_id` is no longer in `review_items` (e.g. already graduated), the transition falls back to `problem_id`.
- **Leitner:** a *success* is `correct` with `first_try: true`. Everything else is a *failure*.
  - failure → box 1, due tomorrow.
  - success on an item that is due → box + 1, due in 3, 7, or 14 days (boxes 2, 3, 4). A success in box 4 removes the item (`review: null, graduated: true`).
  - success on an item not yet due, or on a problem that has no item → no change. `review` then shows the current item, or `null`.
- `400` for an unknown `problem_id`, `source`, or `result`, negative `hints_used`/`duration_ms`, or an invalid `review_problem_id` (different from `problem_id` when `source != "daily"`, unknown `review_problem_id`, or `problem_id` is not a valid sibling of `review_problem_id` — e.g. non-`practice`, different/missing effective skill, cross-level/domain, or difficulty gap `> 1`).

### `POST /api/reports`
Student-side problem report (SD Akhir only, `stage == "sd-akhir"`).
Body `{"problem_id": "...", "attempt_id"?: int, "response"?: {"tries": [...]} | null, "note"?: string (<= 500 chars)}` → `201 ProblemReport` (or `200 ProblemReport` if an identical open report already exists).
- `response` follows the same typed validation as `POST /api/attempts` (invalid/oversized payloads are logged and stored as `NULL`). When `attempt_id` is omitted, the snapshot in `response` is returned as `attempt_response` on `GET /api/parent/reports`.
- Errors: `400 bad_request` (unknown `problem_id`, SD Awal problem, `note` > 500 chars, `attempt_id` does not match `problem_id`, or 500 open reports cap reached), `404 not_found` (`attempt_id` not owned by the active profile).

### `POST /api/lessons/{id}/complete`
Body `{"correct": int, "total": int}`, where `correct` = practice problems right on the first try.
→ `200 {"stars": 1..3, "best_stars": 1..3, "previous_stars": int|null, "new_best": bool}`.
`stars` is for this run (≥90% → 3, ≥70% → 2, otherwise 1); hints do not affect stars (`hints_used` is tracked per attempt and returned in `GET /api/parent/report/{profile_id}` `recent_attempts`). The stored value is the best so far.

### `POST /api/challenges/{id}/complete`
Body `{"score": int, "max_score": int}` → the same shape as lesson completion, with the same thresholds applied to score/max_score.

### `POST /api/simulasi/{id}/complete`
Body `{"score": int, "max_score": int}` (alias `"total"` accepted for `max_score`; `max_score` must equal the simulasi's `max_points` and `0 <= score <= max_score`) → the same shape as lesson/challenge completion (`{"stars", "best_stars", "previous_stars", "new_best"}`), persisted in `challenge_progress` (simulasi ids are validated not to collide with challenge ids).

## Parent

The PIN is per account (`users.parent_pin_hash`).

### `GET /api/parent/status`
`{"pin_set": bool, "unlocked": bool}`. `unlocked` is always `true` while no PIN is set.

### `POST /api/parent/pin`
Body `{"pin": "1234", "current_pin"?: "0000"}`. The PIN must be exactly 4 digits. `current_pin` is required when a PIN already exists (`403 wrong_pin` otherwise).
→ `200 {"pin_set": true, "unlocked": true}` and sets `suugaku_parent`. Existing parent sessions on other devices become invalid.

### `POST /api/parent/unlock`
Body `{"pin": "1234"}` → `200 {"pin_set": true, "unlocked": true}` and sets the cookie.
Errors: `400` if no PIN is set, `403 wrong_pin`, `429 rate_limited`.

### `POST /api/parent/lock`
→ `200 {"pin_set": bool, "unlocked": !pin_set}` and clears the cookie.

### `GET /api/parent/report/{profile_id}` (parent)
```json
{
  "profile": Profile, "stage", "streak", "stars_total",
  "skill_map": [{
    "domain", "level", "stage", "mastery", "attempts", "correct",
    "accuracy": float|null, "lesson_count", "lessons_completed", "unit_ids": [string]
  }],
  "weak_problems": [{
    "problem_id", "prompt", "visual": Visual|null, "answer": Answer,
    "explanation": string|null, "lesson_id": string|null, "lesson_title": string|null,
    "challenge_id": string|null, "unit_id", "domain", "level",
    "attempts", "misses", "last_attempt_at", "last_attempt_id": int|null,
    "last_response": object|null, "last_source": string|null, "last_result": string|null,
    "last_first_try": bool|null, "last_hints_used": int|null, "last_duration_ms": int|null,
    "last_miss_at": string|null, "box": int|null
  }],
  "recent_attempts": [{
    "id", "problem_id", "prompt", "visual": Visual|null, "answer": Answer,
    "explanation": string|null, "lesson_id": string|null,
    "lesson_title": string|null, "challenge_id": string|null, "unit_id", "domain", "level",
    "source", "result", "first_try", "hints_used", "duration_ms",
    "response": object|null, "created_at"
  }],
  "lesson_signals": [{
    "lesson_id", "title", "unit_id", "unit_title": string|null, "domain": string|null,
    "level": int|null, "attempts", "hint_attempts", "total_hints", "avg_hints": float,
    "timed_attempts", "median_duration_ms": int|null, "avg_duration_ms": int|null,
    "hint_heavy": bool, "slow": bool, "completed": bool, "stars": 0..3,
    "discussion_prompt": string|null, "last_attempt_at"
  }],
  "recent_days": [{"day": "YYYY-MM-DD", "active": bool, "attempts", "correct", "duration_ms"}],
  "lessons": [{"lesson_id", "title", "unit_id", "unit_title", "domain", "level",
               "stars", "best_correct", "total", "completed_at"}],
  "challenges": [{"challenge_id", "title", "unit_id", "level", "stars",
                  "best_score", "max_score", "completed_at"}],
  "simulasi": [{"id", "title", "levels": [int], "stars",
                "best_score", "max_score", "completed_at"}]
}
```
- `skill_map` has one cell for every (domain, level) that has units in the content. Cells are sorted by domain in `curriculum.json` order, then by level. `correct` counts first-try correct answers.
- `weak_problems` lists up to 10 problems with at least one miss, most misses first, enriched with `visual`, `answer`, `explanation`, and details (`last_attempt_id`, `last_response`, `last_source`, `last_result`, `last_first_try`, `last_hints_used`, `last_duration_ms`, `last_miss_at`) from the child's latest missed (non-first-try-correct) attempt.
- `recent_attempts` lists up to 30 of the most recent attempts (newest first, sampled from the latest 60 rows and filtered to problems present in the current content; may return fewer than 30 after content removals), enriched with `visual`, `answer`, and `explanation`.
- `lesson_signals` aggregates all attempts per lesson present in the current content (both completed and in-progress), sorted with flagged lessons first, then most recently attempted. Duration stats (`timed_attempts`, `median_duration_ms`, `avg_duration_ms`) exclude `duration_ms = 0` and idle outliers `> 1_800_000` ms (30 minutes). `hint_heavy` is `true` when `attempts >= 3` and `avg_hints >= 1.0` (`total_hints >= attempts`); `slow` is `true` when `timed_attempts >= 3` and `median_duration_ms` meets the level-scaled threshold (`60_000` ms for L1–L2, `90_000` ms for L3–L4, `150_000` ms for L5–L6; defaults to `60_000` ms if level is unknown). `discussion_prompt` carries the lesson's optional parent co-solving prompt ("Ayo diskusi", `null` when absent).
- `recent_days` covers exactly the last 14 days, oldest first, ending today.
- `lessons`, `challenges`, and `simulasi` list completed items only, most recent first. Simulasi scores are clamped on read to `simulasi.max_points` so re-curation never produces `best_score > max_score`.

### `GET /api/parent/challenges` (parent)
`200 [ParentChallengeSummary, ...]` in curriculum order (units in `curriculum.json` order, then each unit's `challenges`). Content only, with no progress, so it needs no selected profile.
```json
[{ "id", "title", "level", "stage", "domain", "domain_title", "unit_id", "unit_title", "problem_count", "max_score" }]
```

### `GET /api/parent/challenges/{id}` (parent)
The full challenge JSON (`id, unit, level, title, time_limit_minutes, problems: [Problem + "points"]`) plus `"stage", "domain", "domain_title", "unit_title", "max_score"`. It has no progress fields. Used by the printable worksheet. `404` for an unknown id.

### `GET /api/parent/reports` (parent)
`200 [ProblemReport, ...]` — up to 100 reports for this account, newest first. `attempt_response` returns the linked attempt's response if present, falling back to the report's own response snapshot (so child-filed reports and reports whose profile/attempt was deleted still preserve the child's answer).
```json
{
  "id": 1, "profile_id": uuid|null, "profile_name": string|null,
  "problem_id": "...", "attempt_id": int|null, "attempt_response": object|null,
  "note": "...", "created_at": "...", "resolved_at": null,
  "prompt": string|null, "answer": Answer|null, "domain": string|null,
  "level": int|null, "lesson_id": string|null, "lesson_title": string|null
}
```

### `POST /api/parent/reports` (parent)
Body `{"problem_id": "...", "profile_id"?: uuid, "attempt_id"?: int, "response"?: {"tries": [...]} | null, "note"?: string (<= 500 chars)}` → `201 ProblemReport` (or `200 ProblemReport` if an identical open report already exists).
- Validates `problem_id` exists in content, `profile_id` (if given) belongs to this account, and `attempt_id` (if given) belongs to a profile of this account and matches `problem_id` (and `profile_id` when both are provided). If `profile_id` is omitted while `attempt_id` is given, `profile_id` is populated from the attempt.
- Errors: `400 bad_request` (unknown `problem_id`, `note` > 500 chars, `attempt_id` mismatch with `problem_id`/`profile_id`, or 500 open reports cap reached), `403 parent_locked`, `404 not_found` (`profile_id` or `attempt_id` unknown or owned by another account).

### `DELETE /api/parent/reports/{id}` (parent)
→ `204`, `403 parent_locked`, or `404` if unknown, non-numeric, or owned by another account.
