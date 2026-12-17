import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@tixflow/shared';
import {
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import type { Response } from 'express';
import { CurrentPrincipal, Public, Roles } from '../auth/auth.decorators';
import type { Principal } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import {
  conversation,
  guestMemory,
  memory,
  recent,
  safeQuestion,
  saveTurn,
  scope,
} from './conversation';
import { respond } from './respond';

class Page {
  @IsOptional() @IsUUID() before?: string;
}
class History extends Page {
  @IsOptional() @IsUUID() conversationId?: string;
}

class Ask {
  @IsOptional() @IsUUID() conversationId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(8) history?: unknown[];
  @IsOptional() @IsString() @Matches(/^[a-z0-9_-]{1,200}$/i) eventSlug?: string;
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
  @Header('Cache-Control', 'private, no-store')
  @Get('conversations')
  async conversations(@CurrentPrincipal() p: Principal, @Query() query: Page) {
    if (query.before) await conversation(this.db, p, query.before);
    return this.db.assistantConversation.findMany({
      where: scope(p),
      ...(query.before ? { cursor: { id: query.before }, skip: 1 } : {}),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, updatedAt: true },
      take: 25,
    });
  }

  @Delete('conversations/:id')
  async remove(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    await this.db.assistantConversation.deleteMany({ where: { id, ...scope(p) } });
    return { deleted: true };
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('history')
  async history(@CurrentPrincipal() p: Principal, @Query() query: History) {
    const conversationId = await conversation(this.db, p, query.conversationId);
    if (!conversationId) return [];
    const where = { userId: p.user.id, conversationId };
    if (
      query.before &&
      !(await this.db.assistantTurn.findFirst({
        where: { ...where, id: query.before },
        select: { id: true },
      }))
    )
      return [];
    const turns = await this.db.assistantTurn.findMany({
      where,
      ...(query.before ? { cursor: { id: query.before }, skip: 1 } : {}),
      orderBy: [...recent],
      take: 30,
      select: {
        id: true,
        conversationId: true,
        question: true,
        answer: true,
        attachments: true,
        links: true,
        createdAt: true,
      },
    });
    return turns.reverse().map((t) => ({ ...t, question: safeQuestion(t.question) }));
  }

  @Public()
  @Post('guest')
  guest(@Body() body: Ask, @Res() res: Response) {
    return this.reply(body, res);
  }

  @Post('chat')
  chat(@Body() body: Ask, @Res() res: Response, @CurrentPrincipal() p: Principal) {
    return this.reply(body, res, p);
  }

  private async reply(body: Ask, res: Response, p?: Principal) {
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(50000)]);
    const question = body.question.trim();
    const state = p
      ? await memory(this.db, p, body.conversationId, body.previous)
      : guestMemory(body.history, body.previous);
    res.set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    const send = (data: unknown) => {
      if (!controller.signal.aborted) res.write(JSON.stringify(data) + '\n');
    };
    const progress = (text: string) => send({ progress: text });
    progress('Tôi đang kiểm tra yêu cầu của bạn…');
    try {
      const { answer, context, links, ...display } = await respond(
        this.db,
        p,
        question,
        state,
        signal,
        progress,
        body.eventSlug,
      );
      if (controller.signal.aborted) return;
      const attachments = [
        ...(display.schedule ?? []).map((e) => ({
          slug: e.slug,
          title: e.title,
          date: e.startsAt.toISOString(),
          cover: e.coverUrl,
          city: e.venue.city,
          venue: e.venue.name,
        })),
        ...(display.cards ?? []).map((c) => ({
          slug: c.slug,
          title: c.title,
          date: c.date.toISOString(),
          cover: c.cover,
          city: c.city,
          venue: c.venue,
          offer: { id: c.id, section: c.section, chosen: c.chosen },
        })),
      ];
      let conversationId = state.id;
      const saved = {
        answer,
        links,
        context,
        attachments: attachments.length ? attachments : undefined,
      };
      if (p) {
        try {
          conversationId = await saveTurn(this.db, p, state.id, { question, ...saved });
        } catch {
          send({ notice: 'Chưa lưu được lượt trò chuyện này.' });
        }
      }
      // Never replay confirmation forms, raw QR data, approval payloads or cached seat maps.
      send({ ...display, links, conversationId });
      send({
        delta: answer,
        guest: p ? undefined : { ...saved, question: safeQuestion(question) },
      });
    } catch {
      send({ notice: 'Chưa tra cứu được dữ liệu. Bạn hãy thử lại.' });
    } finally {
      res.end();
    }
  }
}
