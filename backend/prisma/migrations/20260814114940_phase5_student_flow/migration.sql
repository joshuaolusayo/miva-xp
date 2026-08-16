-- CreateEnum
CREATE TYPE "student_centre_selection_source" AS ENUM ('SELF_SELECTED', 'ADMIN_REASSIGNED');

-- AlterTable
ALTER TABLE "exams" ADD COLUMN     "bypass_centre_clearance" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "centre_selection_closes_at" TIMESTAMP(3),
ADD COLUMN     "centre_selection_enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "refresh_tokens" ADD COLUMN     "student_id" TEXT;

-- AlterTable
ALTER TABLE "students" ADD COLUMN     "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_login_at" TIMESTAMP(3),
ADD COLUMN     "locked_until" TIMESTAMP(3),
ADD COLUMN     "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "student_exam_centres" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "exam_id" TEXT NOT NULL,
    "centre_id" TEXT NOT NULL,
    "source" "student_centre_selection_source" NOT NULL DEFAULT 'SELF_SELECTED',
    "selected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reassigned_reason" TEXT,
    "reassigned_at" TIMESTAMP(3),

    CONSTRAINT "student_exam_centres_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_exam_centres_exam_id_idx" ON "student_exam_centres"("exam_id");

-- CreateIndex
CREATE INDEX "student_exam_centres_centre_id_idx" ON "student_exam_centres"("centre_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_exam_centres_student_id_exam_id_key" ON "student_exam_centres"("student_id", "exam_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_student_id_idx" ON "refresh_tokens"("student_id");

-- AddForeignKey
ALTER TABLE "student_exam_centres" ADD CONSTRAINT "student_exam_centres_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_exam_centres" ADD CONSTRAINT "student_exam_centres_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_exam_centres" ADD CONSTRAINT "student_exam_centres_centre_id_fkey" FOREIGN KEY ("centre_id") REFERENCES "centres"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
