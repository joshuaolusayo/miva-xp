import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ExportsController } from './exports.controller';
import { ReportsService } from './reports.service';
import { ExportsService } from './exports.service';
import { ExportStorageService } from './export-storage.service';
import { MonitoringModule } from '@/modules/monitoring/monitoring.module';

@Module({
  imports: [MonitoringModule],
  controllers: [ReportsController, ExportsController],
  providers: [ReportsService, ExportsService, ExportStorageService],
})
export class ReportsModule {}
