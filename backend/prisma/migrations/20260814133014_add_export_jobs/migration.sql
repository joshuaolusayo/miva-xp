-- CreateEnum
CREATE TYPE "report_type" AS ENUM ('EXAMINATION_SUMMARY', 'CENTRE_ATTENDANCE', 'CENTRE_UTILISATION', 'UNIQUE_STUDENTS');

-- CreateEnum
CREATE TYPE "export_format" AS ENUM ('CSV', 'XLSX');

-- CreateEnum
CREATE TYPE "export_status" AS ENUM ('QUEUED', 'PROCESSING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "export_jobs" (
    "id" TEXT NOT NULL,
    "report_type" "report_type" NOT NULL,
    "format" "export_format" NOT NULL DEFAULT 'CSV',
    "params" JSONB,
    "status" "export_status" NOT NULL DEFAULT 'QUEUED',
    "requested_by_id" TEXT,
    "file_path" TEXT,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "row_count" INTEGER,
    "error_message" TEXT,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "export_jobs_status_idx" ON "export_jobs"("status");

-- CreateIndex
CREATE INDEX "export_jobs_requested_by_id_idx" ON "export_jobs"("requested_by_id");

-- CreateIndex
CREATE INDEX "export_jobs_requested_at_idx" ON "export_jobs"("requested_at");

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
