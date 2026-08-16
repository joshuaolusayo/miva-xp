-- Centre selection is per EXAM PERIOD, not per exam.
-- 1) ExamPeriod entity + a default period spanning the current exam cycle.
CREATE TABLE "exam_periods" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "exam_periods_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "exam_periods_starts_at_ends_at_idx" ON "exam_periods"("starts_at", "ends_at");

INSERT INTO "exam_periods" ("id", "name", "starts_at", "ends_at", "created_at", "updated_at")
SELECT '11111111-1111-4111-8111-111111111111',
       '2026 First Semester',
       COALESCE(MIN("scheduled_start_at"), CURRENT_TIMESTAMP - INTERVAL '30 days'),
       COALESCE(MAX("scheduled_end_at"), CURRENT_TIMESTAMP + INTERVAL '60 days'),
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
FROM "exams";

-- 2) Exams belong to a period.
ALTER TABLE "exams" ADD COLUMN "period_id" TEXT;

UPDATE "exams" SET "period_id" = '11111111-1111-4111-8111-111111111111';

-- 3) Replace student_exam_centres (student x exam) with per-period selections.
CREATE TABLE "student_centre_selections" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "period_id" TEXT NOT NULL,
    "centre_id" TEXT NOT NULL,
    "source" "student_centre_selection_source" NOT NULL DEFAULT 'SELF_SELECTED',
    "selected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reassigned_reason" TEXT,
    "reassigned_at" TIMESTAMP(3),
    CONSTRAINT "student_centre_selections_pkey" PRIMARY KEY ("id")
);

INSERT INTO "student_centre_selections"
    ("id", "student_id", "period_id", "centre_id", "source", "selected_at", "reassigned_reason", "reassigned_at")
SELECT DISTINCT ON (sec."student_id")
       sec."id", sec."student_id", e."period_id", sec."centre_id", sec."source", sec."selected_at",
       sec."reassigned_reason", sec."reassigned_at"
FROM "student_exam_centres" sec
JOIN "exams" e ON e."id" = sec."exam_id"
ORDER BY sec."student_id", sec."selected_at" DESC;

CREATE UNIQUE INDEX "student_centre_selections_student_id_period_id_key"
    ON "student_centre_selections"("student_id", "period_id");
CREATE INDEX "student_centre_selections_period_id_idx" ON "student_centre_selections"("period_id");
CREATE INDEX "student_centre_selections_centre_id_idx" ON "student_centre_selections"("centre_id");
CREATE INDEX "exams_period_id_idx" ON "exams"("period_id");

ALTER TABLE "student_centre_selections" ADD CONSTRAINT "student_centre_selections_student_id_fkey"
    FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_centre_selections" ADD CONSTRAINT "student_centre_selections_period_id_fkey"
    FOREIGN KEY ("period_id") REFERENCES "exam_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_centre_selections" ADD CONSTRAINT "student_centre_selections_centre_id_fkey"
    FOREIGN KEY ("centre_id") REFERENCES "centres"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "exams" ADD CONSTRAINT "exams_period_id_fkey"
    FOREIGN KEY ("period_id") REFERENCES "exam_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4) Drop the old per-exam surface.
DROP TABLE "student_exam_centres";
ALTER TABLE "exams" DROP COLUMN "centre_selection_closes_at";
ALTER TABLE "exams" DROP COLUMN "centre_selection_enabled";
