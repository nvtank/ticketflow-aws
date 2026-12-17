import { Body, Controller, Get, Inject, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@tixflow/shared';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import type { Response } from 'express';
import { allowedTables, findArtist, localDate, lookup } from './lookup';
import { composeReply, planQuestion } from './model';
import { CurrentPrincipal, Public, Roles } from '../auth/auth.decorators';
import type { Principal } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { routeQuestion } from './scope';
import { artistSchedule, fold, preferences, recommend } from './search';
import { guideFacts, guideTopic } from './guide';
import { approvalPreview, approvalRequest, organizationPreview } from './approval';

class Ask {
  @IsOptional() @IsString() @Length(1, 600) previous?: string;
  @IsString() @Length(1, 600) @Matches(/\S/) question!: string;
}

@Controller('assistant')
@Throttle({ default: { limit: 15, ttl: 60000 } })
export class AssistantController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  @Roles(UserRole.CUSTOMER)
  @Get('refund-orders')
  refundable(@CurrentPrincipal() p: Principal) {
    const userId = p.user.id;
    return this.db.order.findMany({
      where: {
        userId,
        status: 'PAID',
        totalVnd: { gt: 0 },
        refunds: { none: { kind: 'ORDER', status: { not: 'REJECTED' } } },
        OR: [
          { event: { status: 'CANCELLED' } },
          {
            event: { startsAt: { gt: new Date() } },
            items: {
              every: {
                ticket: { is: { status: 'VALID', OR: [{ ownerId: userId }, { ownerId: null }] } },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        totalVnd: true,
        event: { select: { title: true } },
        items: { select: { seat: { select: { code: true } } } },
      },
      orderBy: { paidAt: 'desc' },
    });
  }
  @Get('history')
  async history(@CurrentPrincipal() p: Principal) {
    return (
      await this.db.assistantTurn.findMany({
        where: { userId: p.user.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { question: true, answer: true, attachments: true },
      })
    ).reverse();
  }
  @Public()
  @Post('guest')
  guest(@Body() body: Ask, @Res() res: Response) {
    return this.reply(body.question, res, undefined, body.previous);
  }
  @Post('chat')
  chat(@Body() body: Ask, @Res() res: Response, @CurrentPrincipal() p: Principal) {
    return this.reply(body.question, res, p, body.previous);
  }
  private async reply(question: string, res: Response, p?: Principal, previous?: string) {
    const role = p?.user.role ?? 'GUEST';
    const q = fold(question);
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(56000)]);
    const tables = allowedTables(p);
    const plan = await planQuestion(
      question,
      role,
      signal,
      role === 'STAFF' ? undefined : previous,
      tables,
    );
    if (controller.signal.aborted) return;
    const intent =
      plan?.intent === 'approveNamed' ? 'approveNamed|' + (plan.target ?? '') : plan?.intent;
    const action = routeQuestion(question, role, intent, previous);
    const topic = action === 'guide' ? guideTopic(question, plan?.topic, previous) : undefined;
    const tool = [
      'assignStaff',
      'changePrice',
      'submitEvent',
      'createEvent',
      'verifyTicket',
      'refundOrder',
    ].includes(action)
      ? action
      : undefined;
    const request =
      role === 'ADMIN' && (action === 'approveEvent' || action === 'approveNamed')
        ? approvalRequest(question, intent)
        : undefined;
    const [events, organizations] = await Promise.all([
      request && request.kind !== 'organization' ? approvalPreview(this.db, request.target) : [],
      request && request.kind !== 'event' ? organizationPreview(this.db, request.target) : [],
    ]);
    const matches = [
      ...organizations.map((o) => ({
        kind: 'organization',
        id: o.id,
        title: o.name,
        slug: o.slug,
        updatedAt: o.updatedAt,
        members: o._count.members,
        events: o._count.events,
      })),
      ...events.map((e) => ({ ...e, kind: 'event' })),
    ];
    const approvals = matches.length <= 5 ? matches : [];
    const reports = {
      pendingEvents: 'PENDING_APPROVAL',
      publishedEvents: 'PUBLISHED',
      rejectedEvents: 'REJECTED',
      allEvents: undefined,
    } as const;
    let total: number | undefined;
    if (role === 'ADMIN' && action === 'pendingOrganizations')
      total = await this.db.organization.count({ where: { status: 'PENDING' } });
    else if (role === 'ADMIN' && Object.hasOwn(reports, action)) {
      const status = reports[action as keyof typeof reports];
      total = await this.db.event.count({ where: status ? { status } : {} });
    }
    const chart = action === 'chart';
    const staff = action === 'staff';
    const artist =
      action === 'artistSchedule' || action === 'search'
        ? await findArtist(this.db, question, plan?.artist)
        : undefined;
    const scheduleRequested =
      action === 'artistSchedule' ||
      (action === 'search' &&
        !!artist &&
        /lich (dien|show)|show nao|cac show|bieu dien o dau|concert nao/.test(q));
    const city =
      preferences(q).city ?? (plan?.city ? fold(plan.city).replace(/^tp\.?\s+/, '') : undefined);
    const schedule =
      scheduleRequested && artist
        ? (await artistSchedule(this.db, artist.id)).filter(
            (e) => !city || fold(e.venue.city).includes(city),
          )
        : [];
    const cards =
      action === 'search' && !scheduleRequested && (!plan?.artist || artist)
        ? await recommend(this.db, q, { ...plan, artistId: artist?.id })
        : [];
    const accounts =
      action === 'users' && role === 'ADMIN'
        ? {
            total: await this.db.user.count(),
            recent: await this.db.user.findMany({
              select: { name: true, role: true, isActive: true },
              orderBy: { createdAt: 'desc' },
              take: 5,
            }),
          }
        : undefined;

    if (controller.signal.aborted) return;
    res.set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    const send = (data: unknown) => res.write(JSON.stringify(data) + '\n');
    const onReview = () => {
      if (!controller.signal.aborted) send({ progress: 'Tôi đang kiểm tra lại câu trả lời…' });
    };
    send({
      progress: cards.length
        ? 'Tôi đang so sánh các lựa chọn cho bạn…'
        : 'Tôi đang soạn câu trả lời…',
      guide: topic === 'booking' || topic === 'overview',
      tool,
      cards,
      schedule,
      chart,
      staff,
      accounts,
      approvals,
      approvalReason: organizations.length ? request?.reason : undefined,
      queue:
        action === 'pendingEvents'
          ? 'events'
          : action === 'pendingOrganizations'
            ? 'organizations'
            : undefined,
    });
    const permitted = !['refuse', 'denied', 'usersDenied'].includes(action);
    const read = async (query: unknown) => {
      if (!permitted || signal.aborted) return { error: 'not permitted' };
      send({ progress: 'Tôi đang tra cứu dữ liệu trên TickFlow…' });
      return lookup(this.db, p, query);
    };
    let answer: string | undefined;
    try {
      const data = action === 'lookup' && plan?.query ? await read(plan.query) : undefined;
      answer = await composeReply(
        {
          question,
          role,
          previous: role === 'STAFF' ? undefined : previous,
          action: scheduleRequested ? 'artistSchedule' : action,
          tables: permitted ? tables : [],
          facts: {
            today: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }),
            data,
            query: data ? plan?.query : undefined,
            topic,
            product: action === 'guide' ? guideFacts : undefined,
            form: tool,
            requiresConfirmation: !!tool || !!request,
            approvalMatches: request ? matches.length : undefined,
            approvalType: request?.kind,
            reportCount: total,
            accountTotal: accounts?.total,
            chart,
            staff,
            artist: artist?.name,
            artistNotFound: !!plan?.artist && !artist,
            schedule: scheduleRequested
              ? schedule.map((e) => ({
                  title: e.title,
                  venue: e.venue,
                  date: localDate(e.startsAt),
                }))
              : undefined,
            offers: cards.map((c) => ({
              title: c.title,
              date: localDate(c.date),
              city: c.city,
              section: c.section,
              seats: c.chosen,
              totalVnd: c.total,
              held: false,
              description: c.description,
            })),
          },
        },
        signal,
        onReview,
        read,
      );
    } catch {
      /* The UI reports an unavailable answer instead of inventing one. */
    }
    if (controller.signal.aborted) return;
    if (!answer) {
      send({ notice: 'Chưa nhận được câu trả lời đã xác minh từ GPT. Bạn vui lòng thử lại.' });
      res.end();
      return;
    }
    const attachments = [
      ...schedule.map((e) => ({
        slug: e.slug,
        title: e.title,
        date: e.startsAt.toISOString(),
        cover: e.coverUrl,
        city: e.venue.city,
        venue: e.venue.name,
      })),
      ...cards.map((c) => ({
        slug: c.slug,
        title: c.title,
        date: c.date.toISOString(),
        cover: c.cover,
        city: c.city,
        venue: c.venue,
        offer: { id: c.id, section: c.section, chosen: c.chosen },
      })),
    ];
    try {
      if (
        p &&
        action !== 'refuse' &&
        !request &&
        !tool &&
        (role !== 'STAFF' || question === 'Lịch phân công' || attachments.length > 0) &&
        !accounts &&
        total === undefined &&
        action !== 'lookup' &&
        !controller.signal.aborted
      )
        await this.db.assistantTurn.create({
          data: {
            userId: p.user.id,
            question,
            answer,
            ...(attachments.length ? { attachments } : {}),
          },
        });
    } catch {
      send({ notice: 'Chưa lưu được hội thoại.' });
    }
    if (!controller.signal.aborted)
      send({ delta: answer, ...(!p && attachments.length ? { attachments } : {}) });
    res.end();
  }
}
