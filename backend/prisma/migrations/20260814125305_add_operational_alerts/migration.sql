-- CreateEnum
CREATE TYPE "operational_alert_type" AS ENUM ('CAPACITY_REACHED', 'LOW_AVAILABILITY', 'MASS_DISCONNECTION', 'UNEXPECTED_DEVICE_COUNT', 'EXAMINATION_INCIDENT');

-- CreateEnum
CREATE TYPE "operational_alert_severity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateTable
CREATE TABLE "operational_alerts" (
    "id" TEXT NOT NULL,
    "type" "operational_alert_type" NOT NULL,
    "severity" "operational_alert_severity" NOT NULL DEFAULT 'WARNING',
    "centre_id" TEXT,
    "exam_id" TEXT,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "acknowledged_at" TIMESTAMP(3),
    "acknowledged_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operational_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "operational_alerts_type_centre_id_exam_id_idx" ON "operational_alerts"("type", "centre_id", "exam_id");

-- CreateIndex
CREATE INDEX "operational_alerts_created_at_idx" ON "operational_alerts"("created_at");

-- AddForeignKey
ALTER TABLE "operational_alerts" ADD CONSTRAINT "operational_alerts_centre_id_fkey" FOREIGN KEY ("centre_id") REFERENCES "centres"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_alerts" ADD CONSTRAINT "operational_alerts_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
