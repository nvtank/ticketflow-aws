import { Module } from '@nestjs/common';
import { CheckInModule } from '../check-in/check-in.module';
import { OperationsController } from './operations.controller';
import { EventOperationsService } from './event-operations.service';
import { TicketActionsService } from './ticket-actions.service';
import { RefundsService } from './refunds.service';
import { AttendanceReportService } from './attendance-report.service';
@Module({
  imports: [CheckInModule],
  controllers: [OperationsController],
  providers: [
    EventOperationsService,
    TicketActionsService,
    RefundsService,
    AttendanceReportService,
  ],
})
export class OperationsModule {}
