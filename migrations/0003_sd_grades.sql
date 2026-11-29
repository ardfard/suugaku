-- Scope narrowed to SD (kelas 1–6). Clamp any SMP/SMA grade to kelas 6, then
-- tighten the grade check. Attempt rows with legacy `self_*` results are kept.
UPDATE profiles SET grade = 6 WHERE grade > 6;

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_grade_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_grade_check CHECK (grade BETWEEN 1 AND 6);
