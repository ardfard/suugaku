-- Suugaku initial schema (DESIGN.md §6 "Model data").

CREATE TABLE profiles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    avatar      TEXT NOT NULL,
    grade       INT NOT NULL CHECK (grade BETWEEN 1 AND 12),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE attempts (
    id           BIGSERIAL PRIMARY KEY,
    profile_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    problem_id   TEXT NOT NULL,
    lesson_id    TEXT NULL,
    unit_id      TEXT NULL,
    source       TEXT NOT NULL CHECK (source IN ('lesson', 'practice', 'daily', 'challenge')),
    result       TEXT NOT NULL CHECK (result IN ('correct', 'incorrect', 'self_full', 'self_partial', 'self_none')),
    first_try    BOOLEAN NOT NULL,
    hints_used   INT NOT NULL DEFAULT 0 CHECK (hints_used >= 0),
    duration_ms  INT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX attempts_profile_created_idx ON attempts (profile_id, created_at DESC);
CREATE INDEX attempts_profile_problem_idx ON attempts (profile_id, problem_id);

CREATE TABLE lesson_progress (
    profile_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lesson_id     TEXT NOT NULL,
    unit_id       TEXT NOT NULL,
    stars         INT NOT NULL CHECK (stars BETWEEN 0 AND 3),
    best_correct  INT NOT NULL CHECK (best_correct >= 0),
    total         INT NOT NULL CHECK (total >= 0),
    completed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, lesson_id)
);

CREATE TABLE challenge_progress (
    profile_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    challenge_id  TEXT NOT NULL,
    stars         INT NOT NULL CHECK (stars BETWEEN 0 AND 3),
    best_score    INT NOT NULL CHECK (best_score >= 0),
    max_score     INT NOT NULL CHECK (max_score >= 0),
    completed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, challenge_id)
);

CREATE TABLE review_items (
    profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    problem_id  TEXT NOT NULL,
    lesson_id   TEXT NULL,
    box         INT NOT NULL CHECK (box BETWEEN 1 AND 4),
    due_on      DATE NOT NULL,
    PRIMARY KEY (profile_id, problem_id)
);
CREATE INDEX review_items_due_idx ON review_items (profile_id, due_on);

CREATE TABLE activity_days (
    profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    day         DATE NOT NULL,
    PRIMARY KEY (profile_id, day)
);

CREATE TABLE settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
);
