import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Principal } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { Prisma } from '../generated/prisma/client';
import { redact } from './model';
import { fold } from './search';

export const preferenceSchema = z.object({
  eventTitle: z.string().max(180).optional(),
  artist: z.string().max(100).optional(),
  count: z.number().int().min(0).max(9999).optional(),
  city: z.string().max(100).optional(),
  budget: z.number().nonnegative().max(1e11).optional(),
  genre: z.string().max(60).optional(),
  section: z.string().max(100).optional(),
  options: z.array(z.string().max(180)).max(12).optional(),
});
export type Preferences = z.infer<typeof preferenceSchema>;
export type Exchange = { question: string; answer: string };
export type Memory = {
  id?: string;
  history: Exchange[];
  preferences?: Preferences;
  past?: Preferences[];
};
const guestSchema = z
  .array(
    z.object({
      question: z.string().max(600),
      answer: z.string().max(2000),
      context: preferenceSchema.optional(),
    }),
  )
  .max(8);

export function safeQuestion(input: string) {
  // Keep requests to view a QR readable without ever saving ticket credentials.
  if (
    /^(?:(?:cho|toi|minh|muon|xin|xem|lay|mo|hien|thi|ma|qr|ve|cua|check|in|vao|cong|o|dau|voi|nhe|lai|giup|tao|ban)\b[\s?!.,-]*)+$/i.test(
      fold(input),
    )
  )
    return input;
  const cleaned = redact(input);
  return cleaned === '[redacted]' ? '[Đã ẩn thông tin nhạy cảm]' : cleaned;
}

const exchange = (turn: Exchange) => ({
  question: safeQuestion(turn.question),
  answer: redact(turn.answer).slice(0, 850),
});
export function guestMemory(raw: unknown, previous?: string): Memory {
  const parsed = guestSchema.safeParse(raw ?? []);
  if (!parsed.success) throw new BadRequestException('Lịch sử không hợp lệ.');
  const history = parsed.data.map(exchange);
  if (!history.length && previous) history.push({ question: safeQuestion(previous), answer: '' });
  return { history, preferences: parsed.data.reverse().find((t) => t.context)?.context };
}
export const scope = ({ user }: Principal) => ({ userId: user.id, role: user.role });
export const recent = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
export async function conversation(db: DatabaseService, p: Principal, id?: string) {
  const row = await db.assistantConversation.findFirst({
    where: { ...scope(p), id },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });
  if (id && !row) throw new NotFoundException('Không tìm thấy hội thoại.');
  return row?.id;
}

export async function memory(
  db: DatabaseService,
  p: Principal,
  threadId?: string,
  previous?: string,
): Promise<Memory> {
  // The old client sent only the preceding question. Authenticate even that hint against the DB.
  let id = threadId || previous ? await conversation(db, p, threadId) : undefined;
  const rows = id
    ? await db.assistantTurn.findMany({
        where: { conversationId: id, userId: p.user.id },
        select: { question: true, answer: true },
        orderBy: [...recent],
        take: 8,
      })
    : [];
  if (!threadId && rows[0]?.question !== previous) {
    rows.length = 0;
    id = undefined;
  }
  const select = { context: true };
  const where = { userId: p.user.id, conversation: scope(p), context: { not: Prisma.DbNull } };
  const [current, others] = await Promise.all([
    id
      ? db.assistantTurn.findFirst({
          where: { ...where, conversationId: id },
          select,
          orderBy: [...recent],
        })
      : null,
    db.assistantTurn.findMany({
      where: { ...where, ...(id ? { conversationId: { not: id } } : {}) },
      select,
      orderBy: [...recent],
      take: 6,
    }),
  ]);
  return {
    id,
    history: rows.reverse().map(exchange),
    preferences: preferenceSchema.safeParse(current?.context).data,
    past: others.flatMap((r) => preferenceSchema.safeParse(r.context).data ?? []),
  };
}

export async function saveTurn(
  db: DatabaseService,
  p: Principal,
  id: string | undefined,
  turn: Exchange & {
    links?: Prisma.InputJsonValue;
    attachments?: Prisma.InputJsonValue;
    context?: Preferences;
  },
) {
  const question = safeQuestion(turn.question);
  const turns = { create: { ...turn, question, userId: p.user.id } };
  const select = { id: true };
  const row = id
    ? await db.assistantConversation.update({
        where: { id, ...scope(p) },
        data: { updatedAt: new Date(), turns },
        select,
      })
    : await db.assistantConversation.create({
        data: { ...scope(p), title: Array.from(question.trim()).slice(0, 120).join(''), turns },
        select,
      });
  return row.id;
}
