-- Allow 'simulasi' as an attempt source for mixed-domain simulasi sets.

ALTER TABLE attempts
    DROP CONSTRAINT IF EXISTS attempts_source_check,
    ADD CONSTRAINT attempts_source_check
        CHECK (source IN ('lesson', 'practice', 'daily', 'challenge', 'simulasi'));
