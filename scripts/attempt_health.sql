-- Read-only attempt-data health query for Suugaku (DESIGN.md §8 Q1).
--
-- Computes first-try rate, eventual-correct rate, hint usage, median/p90
-- duration (ms), and attempt counts over `attempts` at six granularities:
--   - overall                : all attempts combined (system volume/health)
--   - source                 : all attempts grouped by source ('lesson'|'practice'|'daily'|'challenge'|'simulasi')
--   - problem_source         : all attempts grouped by (problem_id, source)
--   - first_exposure_overall : earliest attempt per (profile_id, problem_id) combined
--   - first_exposure_lesson  : earliest attempt per (profile_id, problem_id) grouped by lesson_id
--   - first_exposure_problem : earliest attempt per (profile_id, problem_id) grouped by problem_id
--
-- Why first-exposure rows?
--   Leitner `daily` reviews and repeat lesson retries revisit problems a child
--   already saw (especially previously missed problems), which biases difficulty
--   metrics if mixed with initial attempts. Q1 difficulty calibration and L1–L2
--   lesson rankings should be driven by `first_exposure_*` rows.
--
-- Duration percentiles:
--   `median_duration_ms` and `p90_duration_ms` exclude `duration_ms = 0` and
--   idle outliers `> 1800000` ms (30 minutes), returning NULL if no attempt in
--   a group has a valid duration in (0, 1800000].
--
-- Note: `level`, `domain`, `difficulty`, and `visual` live in content/ JSON,
-- not in PostgreSQL. Pipe CSV output into scripts/attempt_health_report.py to
-- join with content/ metadata and generate the Markdown/JSON report:
--
--   PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60s" \
--     psql --csv -v ON_ERROR_STOP=1 --no-psqlrc -f scripts/attempt_health.sql \
--     | python3 -B scripts/attempt_health_report.py
--
-- Or against production via Makefile:
--
--   make health-query
--
-- Privacy & safety: outputs only aggregate statistics (no profile_id values,
-- no emails, no response JSON). `default_transaction_read_only=on` is a
-- session-level safety default (not an enforced DB role restriction).

WITH first_exposures AS (
    SELECT DISTINCT ON (profile_id, problem_id)
        profile_id,
        problem_id,
        lesson_id,
        unit_id,
        source,
        result,
        first_try,
        hints_used,
        duration_ms,
        created_at
    FROM attempts
    ORDER BY profile_id, problem_id, created_at ASC, id ASC
),
overall AS (
    SELECT
        'overall'::text AS row_type,
        ''::text AS problem_id,
        ''::text AS lesson_id,
        ''::text AS unit_id,
        ''::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM attempts
    HAVING COUNT(*) > 0
),
by_source AS (
    SELECT
        'source'::text AS row_type,
        ''::text AS problem_id,
        ''::text AS lesson_id,
        ''::text AS unit_id,
        source::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM attempts
    GROUP BY source
),
first_exposure_overall AS (
    SELECT
        'first_exposure_overall'::text AS row_type,
        ''::text AS problem_id,
        ''::text AS lesson_id,
        ''::text AS unit_id,
        ''::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM first_exposures
    HAVING COUNT(*) > 0
),
first_exposure_lesson AS (
    SELECT
        'first_exposure_lesson'::text AS row_type,
        ''::text AS problem_id,
        lesson_id::text AS lesson_id,
        COALESCE(MAX(unit_id), '')::text AS unit_id,
        ''::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM first_exposures
    WHERE lesson_id IS NOT NULL
    GROUP BY lesson_id
),
first_exposure_problem AS (
    SELECT
        'first_exposure_problem'::text AS row_type,
        problem_id::text AS problem_id,
        COALESCE(MAX(lesson_id), '')::text AS lesson_id,
        COALESCE(MAX(unit_id), '')::text AS unit_id,
        ''::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM first_exposures
    GROUP BY problem_id
),
by_problem_source AS (
    SELECT
        'problem_source'::text AS row_type,
        problem_id::text AS problem_id,
        COALESCE(MAX(lesson_id), '')::text AS lesson_id,
        COALESCE(MAX(unit_id), '')::text AS unit_id,
        source::text AS source,
        COUNT(*)::bigint AS attempt_count,
        COUNT(DISTINCT profile_id)::bigint AS unique_profiles,
        COUNT(*) FILTER (WHERE result = 'correct' AND first_try)::bigint AS first_try_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct' AND first_try))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS first_try_rate,
        COUNT(*) FILTER (WHERE result = 'correct')::bigint AS correct_count,
        ROUND(
            (COUNT(*) FILTER (WHERE result = 'correct'))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS correct_rate,
        COALESCE(SUM(hints_used), 0)::bigint AS total_hints,
        ROUND(AVG(hints_used)::numeric, 4)::double precision AS avg_hints,
        COUNT(*) FILTER (WHERE hints_used > 0)::bigint AS hint_used_count,
        ROUND(
            (COUNT(*) FILTER (WHERE hints_used > 0))::numeric
            / NULLIF(COUNT(*), 0),
            4
        )::double precision AS hint_usage_rate,
        ROUND(
            (
                percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS median_duration_ms,
        ROUND(
            (
                percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms)
                FILTER (WHERE duration_ms > 0 AND duration_ms <= 1800000)
            )::numeric,
            1
        )::double precision AS p90_duration_ms,
        MIN(created_at) AS first_attempt_at,
        MAX(created_at) AS last_attempt_at
    FROM attempts
    GROUP BY problem_id, source
),
combined AS (
    SELECT * FROM overall
    UNION ALL
    SELECT * FROM by_source
    UNION ALL
    SELECT * FROM first_exposure_overall
    UNION ALL
    SELECT * FROM first_exposure_lesson
    UNION ALL
    SELECT * FROM first_exposure_problem
    UNION ALL
    SELECT * FROM by_problem_source
)
SELECT *
FROM combined
ORDER BY
    CASE row_type
        WHEN 'overall' THEN 1
        WHEN 'source' THEN 2
        WHEN 'first_exposure_overall' THEN 3
        WHEN 'first_exposure_lesson' THEN 4
        WHEN 'first_exposure_problem' THEN 5
        WHEN 'problem_source' THEN 6
        ELSE 7
    END,
    first_try_rate ASC,
    attempt_count DESC,
    lesson_id ASC,
    problem_id ASC,
    source ASC;
