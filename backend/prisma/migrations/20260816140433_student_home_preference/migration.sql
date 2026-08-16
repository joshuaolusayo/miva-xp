-- CreateTable
CREATE TABLE "student_home_preferences" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "period_id" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_home_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "student_home_preferences_period_id_idx" ON "student_home_preferences"("period_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_home_preferences_student_id_period_id_key" ON "student_home_preferences"("student_id", "period_id");

-- AddForeignKey
ALTER TABLE "student_home_preferences" ADD CONSTRAINT "student_home_preferences_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_home_preferences" ADD CONSTRAINT "student_home_preferences_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "exam_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
