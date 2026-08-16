import { Module } from '@nestjs/common';
import { MapsModule } from '@/modules/maps/maps.module';
import { CentresController } from './centres.controller';
import { CentresService } from './centres.service';

@Module({
  imports: [MapsModule],
  controllers: [CentresController],
  providers: [CentresService],
  exports: [CentresService],
})
export class CentresModule {}
