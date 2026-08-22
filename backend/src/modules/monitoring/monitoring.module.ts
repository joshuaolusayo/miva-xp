import { Module } from '@nestjs/common';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { AttendanceRosterService } from './attendance-roster.service';
import { AttendanceService } from './attendance.service';
import { MonitoringAlertsService } from './monitoring-alerts.service';

@Module({
  controllers: [MonitoringController],
  providers: [MonitoringService, AttendanceService, AttendanceRosterService, MonitoringAlertsService],
  exports: [MonitoringService, AttendanceService],
})
export class MonitoringModule {}
