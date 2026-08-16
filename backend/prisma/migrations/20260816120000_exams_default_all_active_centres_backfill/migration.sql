-- Backfill: exams marked SELECTED_CENTRES that never had any centres assigned
-- were never restricted to a specific set, so they should honour the new
-- "exams run at all active centres by default unless otherwise prevented"
-- behaviour (docs/FEATURES.md). Exams with at least one ExamCentre row stay
-- SELECTED_CENTRES — that assignment is the explicit "otherwise prevented".
UPDATE "exams" e
SET "availability_mode" = 'ALL_ACTIVE_CENTRES'
WHERE e."availability_mode" = 'SELECTED_CENTRES'
  AND NOT EXISTS (
    SELECT 1 FROM "exam_centres" ec WHERE ec."exam_id" = e."id"
  );
