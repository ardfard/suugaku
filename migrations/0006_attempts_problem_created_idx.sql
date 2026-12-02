-- Composite index supporting per-problem ordered attempt lookups:
-- - sticker comeback evaluation: LAG(result) OVER (PARTITION BY problem_id ORDER BY created_at, id)
-- - parent report weak-problem lookup: DISTINCT ON (problem_id) ... ORDER BY problem_id, created_at DESC, id DESC

CREATE INDEX IF NOT EXISTS idx_attempts_profile_problem_created
    ON attempts (profile_id, problem_id, created_at, id);
