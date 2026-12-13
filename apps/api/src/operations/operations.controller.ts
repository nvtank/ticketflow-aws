import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@tixflow/shared';
import { Roles, CurrentPrincipal } from '../auth/auth.decorators';
import type { Principal } from '../auth/auth.types';
import { EventOperationsService } from './event-operations.service';
import { TicketActionsService } from './ticket-actions.service';
import { RefundsService } from './refunds.service';
import { AttendanceReportService } from './attendance-report.service';
import { CheckInService } from '../check-in/check-in.service';
import {
  AdmissionSettingsDto,
  GateDto,
  GateAssignmentDto,
  EventActionDto,
  TransferDto,
  ReissueDto,
  GuestQueryDto,
  ManualAdmissionDto,
  ReasonDto,
  RefundReviewDto,
  RefundQueryDto,
  ReportQueryDto,
  MailQueryDto,
} from './operations.dto';
import { PageDto } from '../events/events.dto';
import { DatabaseService } from '../database/database.service';
import { ENVIRONMENT } from '../config/configuration.module';
import type { Environment } from '../config/environment';
@ApiTags('Ticket operations')
@ApiBearerAuth()
@Controller('operations')
export class OperationsController {
  constructor(
    @Inject(EventOperationsService) private readonly events: EventOperationsService,
    @Inject(TicketActionsService) private readonly tickets: TicketActionsService,
    @Inject(RefundsService) private readonly refunds: RefundsService,
    @Inject(AttendanceReportService) private readonly reports: AttendanceReportService,
    @Inject(CheckInService) private readonly checkIn: CheckInService,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events')
  @ApiQuery({ type: PageDto })
  async managedEvents(@CurrentPrincipal() p: Principal, @Query() q: PageDto) {
    const where =
      p.user.role === 'ADMIN' ? {} : { organization: { members: { some: { userId: p.user.id } } } };
    return this.db.$transaction(async (tx) => {
      const total = await tx.event.count({ where });
      const items = await tx.event.findMany({
        where,
        select: { id: true, title: true, status: true, startsAt: true },
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return {
        items,
        pagination: {
          page: q.page,
          pageSize: q.pageSize,
          total,
          totalPages: Math.ceil(total / q.pageSize),
        },
      };
    });
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events/:id/settings')
  settings(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() p: Principal) {
    return this.events.settings(id, p.user.id);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Patch('events/:id/settings')
  @ApiBody({ type: AdmissionSettingsDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: AdmissionSettingsDto,
  ) {
    return this.events.updateSettings(id, p.user.id, body);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Post('events/:id/gates')
  @ApiBody({ type: GateDto })
  gate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: GateDto,
  ) {
    return this.events.gate(id, p.user.id, body);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Patch('events/:id/gates/:gateId')
  @ApiBody({ type: GateDto })
  updateGate(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('gateId', ParseUUIDPipe) gateId: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: GateDto,
  ) {
    return this.events.gate(id, p.user.id, body, gateId);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Patch('events/:id/staff/:staffId/gates')
  @ApiBody({ type: GateAssignmentDto })
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('staffId', ParseUUIDPipe) staffId: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: GateAssignmentDto,
  ) {
    return this.events.assignGates(id, p.user.id, staffId, body.gateIds);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Post('events/:id/actions')
  @ApiBody({ type: EventActionDto })
  action(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: EventActionDto,
  ) {
    return this.events.action(id, p.user.id, body);
  }
  @Roles(UserRole.STAFF, UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events/:id/guests')
  @ApiQuery({ type: GuestQueryDto })
  guests(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Query() q: GuestQueryDto,
  ) {
    return this.reports.guests(id, p.user.id, q);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events/:id/guests/export')
  @ApiQuery({ type: GuestQueryDto })
  exportGuests(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Query() q: GuestQueryDto,
  ) {
    return this.reports.exportGuests(id, p.user.id, q);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Post('events/:id/manual-admission')
  @ApiBody({ type: ManualAdmissionDto })
  manual(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: ManualAdmissionDto,
  ) {
    return this.checkIn.manual(id, p.user.id, body);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events/:id/report')
  @ApiQuery({ type: ReportQueryDto })
  report(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Query() q: ReportQueryDto,
  ) {
    return this.reports.report(id, p.user.id, q);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('events/:id/report/export')
  @ApiQuery({ type: ReportQueryDto })
  exportReport(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Query() q: ReportQueryDto,
  ) {
    return this.reports.reportCsv(id, p.user.id, q);
  }
  @Roles(UserRole.CUSTOMER)
  @Post('tickets/:id/reissue')
  @ApiBody({ type: ReissueDto })
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  reissue(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: ReissueDto,
  ) {
    return this.tickets.reissue(id, p.user.id, body.reason);
  }
  @Roles(UserRole.CUSTOMER)
  @Post('tickets/:id/transfers')
  @ApiBody({ type: TransferDto })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: TransferDto,
  ) {
    return this.tickets.createTransfer(id, p.user.id, body.email);
  }
  @Roles(UserRole.CUSTOMER)
  @Header('Cache-Control', 'no-store')
  @Get('transfers/me')
  @ApiQuery({ type: PageDto })
  transfers(@CurrentPrincipal() p: Principal, @Query() q: PageDto) {
    return this.tickets.transfers(p.user.id, q.page, q.pageSize);
  }
  @Roles(UserRole.CUSTOMER)
  @Post('transfers/:id/accept')
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() p: Principal) {
    return this.tickets.resolveTransfer(id, p.user.id, true);
  }
  @Roles(UserRole.CUSTOMER)
  @Post('transfers/:id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() p: Principal) {
    return this.tickets.resolveTransfer(id, p.user.id, false);
  }
  @Roles(UserRole.CUSTOMER)
  @Post('orders/:id/refund')
  @ApiBody({ type: ReasonDto })
  requestRefund(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: ReasonDto,
  ) {
    return this.refunds.request(id, p.user.id, body.reason);
  }
  @Roles(UserRole.CUSTOMER, UserRole.ORGANIZER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('refunds')
  @ApiQuery({ type: RefundQueryDto })
  listRefunds(@CurrentPrincipal() p: Principal, @Query() q: RefundQueryDto) {
    return this.refunds.list(p.user.id, p.user.role, q);
  }
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @Post('refunds/:id/review')
  @ApiBody({ type: RefundReviewDto })
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: RefundReviewDto,
  ) {
    return this.refunds.review(id, p.user.id, body);
  }
  @Roles(UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Get('email-deliveries')
  @ApiQuery({ type: MailQueryDto })
  async emailDeliveries(@Query() q: MailQueryDto) {
    const where = q.status ? { status: q.status } : {};
    return this.db.$transaction(async (tx) => {
      const total = await tx.emailDelivery.count({ where });
      const items = await tx.emailDelivery.findMany({
        where,
        select: {
          id: true,
          to: true,
          subject: true,
          status: true,
          attempts: true,
          lastError: true,
          createdAt: true,
          sentAt: true,
          nextAttemptAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
      });
      return {
        enabled: this.env.EMAIL_PROVIDER !== 'disabled',
        items,
        pagination: {
          page: q.page,
          pageSize: q.pageSize,
          total,
          totalPages: Math.ceil(total / q.pageSize),
        },
      };
    });
  }
  @Roles(UserRole.ADMIN)
  @Post('email-deliveries/:id/retry')
  @ApiBody({ type: ReasonDto })
  async retryEmail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() p: Principal,
    @Body() body: ReasonDto,
  ) {
    return this.db.$transaction(async (tx) => {
      const changed = await tx.emailDelivery.updateMany({
        where: { id, status: 'FAILED' },
        data: {
          status: 'PENDING',
          attempts: 0,
          nextAttemptAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      });
      if (!changed.count) throw new ConflictException('Chỉ email đã lỗi mới được gửi lại.');
      await tx.auditLog.create({
        data: {
          actorId: p.user.id,
          action: 'EMAIL_RETRY_REQUESTED',
          entityType: 'EmailDelivery',
          entityId: id,
          metadata: { reason: body.reason },
        },
      });
      return { status: 'PENDING' };
    });
  }
}
