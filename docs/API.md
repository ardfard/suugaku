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
  | 404 | `not_found` | unknown profile (or one owned by another account), unit, lesson, challenge, or endpoint |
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
- **Student endpoints** need a session and `suugaku_profile`: `/me`, `/curriculum`, `/units/*`, `/lessons/*`, `/challenges/*`, `/daily`, `/attempts`.
- **Parent endpoints** (`POST/PATCH/DELETE /profiles`, `/parent/report/*`) are open while no PIN is set. Once a PIN is set, they need an unlocked parent session.
- **Dates** are `"YYYY-MM-DD"` in local time (`TZ_OFFSET_MINUTES`, default WIB +07:00). Timestamps are RFC 3339 UTC.
- `stage` is one of `"sd-awal" | "sd-akhir" | "smp" | "sma"` and is derived from level or grade (1–3, 4–6, 7–9, 10–12).
- `mastery` is a float from 0 to 1 rounded to 3 decimals: the mean of stars/3 over the lessons involved, where unstarted lessons count as 0.
- **Content objects** (lesson, step, Problem, Visual, Answer) are serialized exactly as in DESIGN.md §5. Optional fields that are absent come back as `null` (`visual`, `explanation`, `source`). `answer.value` for `number` is a JSON number and may be rendered as `3.0`. The answer key is included, because grading happens on the client.

`Profile` = `{"id": uuid, "name": string, "avatar": string, "grade": 1..12}`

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
The first account ever registered takes over profiles (with their progress) and the parent PIN that existed before accounts.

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
Body `{"name": string (1–40), "avatar": string (1–64), "grade": 1..12}` → `201 Profile`.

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
  "last_lesson": null | {
    "id": "pola-gambar-berulang", "title": "Pola Berulang",
    "unit_id": "pola-l1-pola-gambar", "unit_title": "Pola Gambar",
    "domain": "pola", "level": 1, "stage": "sd-awal",
    "stars": 0, "completed": false
  }
}
```
- `streak` counts consecutive active days. It ends today, or yesterday if there is no activity yet today.
- `stars_total` = lesson stars + challenge stars.
- `last_lesson` is the lesson with the most recent attempt or completion.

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
This is the full lesson JSON from §5 (`id, unit, title, summary, skills, steps, practice`), plus these fields:
`"level", "stage", "domain", "unit_title", "stars": 0..3, "completed": bool`.

### `GET /api/challenges/{id}`
This is the full challenge JSON (`id, unit, level, title, time_limit_minutes, problems: [Problem + "points"]`), plus these fields:
`"stage", "domain", "unit_title", "max_score" (sum of points), "stars", "completed", "best_score": int|null`.

### `GET /api/daily`
```json
{
  "size": 10,
  "review_count": 1, "new_count": 8, "refresh_count": 1,
  "problems": [ Problem + {
    "lesson_id": string|null, "challenge_id": string|null, "unit_id", "domain",
    "level", "stage", "reason": "review"|"new"|"refresh", "box": 1..4|null
  } ]
}
```
The queue has `size` problems: 10, or 5 when the profile's grade is in the SMA stage. It is filled in this order and may be shorter, or empty if no lesson has been started:
1. **review**: Leitner items due today or earlier, oldest due date first, then lowest box. Challenge problems can appear here.
2. **new**: practice problems never attempted, taken from lessons the student has started. The queue alternates between lessons, starting with the most recently active one.
3. **refresh**: practice problems from started lessons that were already attempted but are not scheduled in Leitner, least recently attempted first.

Check-step problems are never offered as new or refresh. They only appear as reviews after a miss.

### `POST /api/attempts`
Body:
```json
{"problem_id": "...", "lesson_id"?: "...", "unit_id"?: "...",
 "source": "lesson"|"practice"|"daily"|"challenge",
 "result": "correct"|"incorrect"|"self_full"|"self_partial"|"self_none",
 "first_try": bool, "hints_used"?: int, "duration_ms"?: int}
```
→ `201`
```json
{"id": 123, "outcome": "success"|"failure",
 "review": null | {"box": 1..4, "due_on": "YYYY-MM-DD"},
 "graduated": false}
```
- Send **one attempt per problem shown**, with the final result. If the first answer was wrong and the retry was right, send `result: "correct", first_try: false`.
- The server takes `lesson_id` and `unit_id` from the content. The client values are only used when the content has none.
- **Leitner:** a *success* is `correct` with `first_try: true`, or `self_full`. Everything else is a *failure*.
  - failure → box 1, due tomorrow.
  - success on an item that is due → box + 1, due in 3, 7, or 14 days (boxes 2, 3, 4). A success in box 4 removes the item (`review: null, graduated: true`).
  - success on an item not yet due, or on a problem that has no item → no change. `review` then shows the current item, or `null`.
- `400` for an unknown `problem_id`, `source`, or `result`.

### `POST /api/lessons/{id}/complete`
Body `{"correct": int, "total": int}`, where `correct` = practice problems right on the first try.
→ `200 {"stars": 1..3, "best_stars": 1..3, "previous_stars": int|null, "new_best": bool}`.
`stars` is for this run (≥90% → 3, ≥70% → 2, otherwise 1). The stored value is the best so far.

### `POST /api/challenges/{id}/complete`
Body `{"score": int, "max_score": int}` → the same shape as lesson completion, with the same thresholds applied to score/max_score.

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
    "problem_id", "prompt", "lesson_id": string|null, "lesson_title": string|null,
    "challenge_id": string|null, "unit_id", "domain", "level",
    "attempts", "misses", "last_attempt_at", "box": int|null
  }],
  "recent_days": [{"day": "YYYY-MM-DD", "active": bool, "attempts", "correct", "duration_ms"}],
  "lessons": [{"lesson_id", "title", "unit_id", "unit_title", "domain", "level",
               "stars", "best_correct", "total", "completed_at"}],
  "challenges": [{"challenge_id", "title", "unit_id", "level", "stars",
                  "best_score", "max_score", "completed_at"}]
}
```
- `skill_map` has one cell for every (domain, level) that has units in the content. Cells are sorted by domain in `curriculum.json` order, then by level. `correct` counts first-try correct answers and `self_full`.
- `weak_problems` lists up to 10 problems with at least one miss, most misses first.
- `recent_days` covers exactly the last 14 days, oldest first, ending today.
- `lessons` and `challenges` list completed items only, most recent first.
