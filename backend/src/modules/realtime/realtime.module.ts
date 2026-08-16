import { Module } from '@nestjs/common';
import { AuthModule } from '@/modules/auth/auth.module';
import { DevicesModule } from '@/modules/devices/devices.module';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeReconciliationService } from './realtime-reconciliation.service';

@Module({
  imports: [AuthModule, DevicesModule],
  providers: [RealtimeGateway, RealtimeReconciliationService],
})
export class RealtimeModule {}
