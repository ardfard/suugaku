-- Store child responses on attempts and support parent/SD-Akhir problem reports.

ALTER TABLE attempts ADD COLUMN response JSONB NULL;

CREATE TABLE problem_reports (
    id           BIGSERIAL PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    profile_id   UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
    problem_id   TEXT NOT NULL,
    attempt_id   BIGINT NULL REFERENCES attempts(id) ON DELETE SET NULL,
    response     JSONB NULL,
    note         TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at  TIMESTAMPTZ NULL
);

CREATE INDEX problem_reports_user_created_idx ON problem_reports (user_id, created_at DESC);
-- Supports maintainer queries aggregating or inspecting reports by problem.
CREATE INDEX problem_reports_problem_idx ON problem_reports (problem_id);
CREATE INDEX problem_reports_attempt_idx ON problem_reports (attempt_id) WHERE attempt_id IS NOT NULL;
CREATE INDEX problem_reports_profile_idx ON problem_reports (profile_id) WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX problem_reports_open_dedupe_idx
    ON problem_reports (
        user_id,
        problem_id,
        COALESCE(attempt_id, 0),
        COALESCE(profile_id, '00000000-0000-0000-0000-000000000000'::uuid)
    )
    WHERE resolved_at IS NULL;
