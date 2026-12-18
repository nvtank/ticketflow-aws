import { z } from 'zod';
import type { DatabaseService } from '../database/database.service';
import { findArtist } from './lookup';
import { redact } from './model';
import { fold } from './search';

// When the model is unavailable, accept a small grammar and render typed
// Wikidata statements only. Never display arbitrary descriptions or snippets.
const kinds = {
  birth: ['Q177220', 'Q488205', 'Q639669', 'Q36834', 'Q753110', 'Q183945', 'Q2252262'],
  band: ['Q641066', 'Q215380', 'Q5741069', 'Q2088357', 'Q216337'],
  tour: ['Q1573906', 'Q182832'],
} as const;

function dateRequest(question: string) {
  const text = question
    .trim()
    .normalize('NFKC')
    .replace(/[?!.]+$/, '');
  const q = fold(text);
  const suffix = q.match(
    / (sinh|thanh lap|duoc thanh lap|dien ra|bat dau|ket thuc) (?:tu |vao )?(?:ngay nao|nam nao|khi nao|bao gio|luc nao|thoi gian nao|khi nao den khi nao)$/,
  );
  if (!suffix) return;
  const kind = suffix[1] === 'sinh' ? 'birth' : suffix[1]?.includes('thanh lap') ? 'band' : 'tour';
  const prefix = q.match(
    /^(?:cho (?:toi|minh) (?:hoi|biet) )?(?:ca si |nghe si |nhac si |nhom nhac |ban nhac |concert |chuyen luu dien )?/,
  )![0];
  const name = text.slice(prefix.length, suffix.index).trim();
  if (!/^[\p{L}][\p{L}\p{M} ’'&-]{1,59}$/u.test(name) || name.split(' ').length > 8) return;
  return { name, kind } as const;
}

const search = z.object({
  search: z.array(z.object({ id: z.string().regex(/^Q\d+$/), label: z.string().optional() })),
});
const claims = z.record(
  z.string(),
  z.array(
    z.object({
      rank: z.string(),
      mainsnak: z.object({ datavalue: z.object({ value: z.unknown() }).optional() }),
    }),
  ),
);
type Claims = z.infer<typeof claims>;
function values(data: Claims, property: string) {
  const rows = data[property] ?? [];
  const rank = rows.some((r) => r.rank === 'preferred') ? 'preferred' : 'normal';
  return rows.filter((r) => r.rank === rank).map((r) => r.mainsnak.datavalue?.value);
}
function date(data: Claims, property: string) {
  const dates = values(data, property);
  if (dates.length !== 1) return;
  const parsed = z
    .object({
      time: z.string(),
      precision: z.number(),
      calendarmodel: z.string().endsWith('/Q1985727'),
    })
    .safeParse(dates[0]).data;
  if (!parsed || parsed.precision < 9) return;
  const parts = parsed.time.match(/^\+(\d{4})-(\d\d)-(\d\d)T/);
  if (!parts) return;
  const [, year, month, day] = parts;
  if (parsed.precision === 9) return year;
  return parsed.precision === 10 ? month + '/' + year : day + '/' + month + '/' + year;
}

async function wikidata(params: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const url = new URL('https://www.wikidata.org/w/api.php');
  url.search = new URLSearchParams({ ...params, format: 'json' }).toString();
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    headers: { 'User-Agent': 'TickFlow/0.1 (https://github.com/nvtank/ticketflow-aws)' },
  });
  if (!response.ok) return;
  return response.json();
}

export async function musicDate(
  db: DatabaseService,
  question: string,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const request = dateRequest(question);
  if (
    !request ||
    signal.aborted ||
    redact(question) !== question ||
    /\b(otp|account|tai khoan|ma don|dia chi|email|so dien thoai|don hang|ho ten|admin|mat khau|ma so|lien he)\b/.test(
      fold(question),
    )
  )
    return;
  const { kind, name } = request;
  if (kind === 'tour') {
    const events = await db.event.findMany({
      where: {
        status: { in: ['PUBLISHED', 'COMPLETED'] },
        organization: { status: 'APPROVED' },
        title: { equals: name, mode: 'insensitive' },
      },
      select: { title: true, startsAt: true, endsAt: true, slug: true },
      take: 2,
    });
    if (events.length === 1 && events[0]) {
      const event = events[0];
      const format = (d: Date) => d.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      return {
        answer:
          event.title +
          ' diễn ra từ ' +
          format(event.startsAt) +
          ' đến ' +
          format(event.endsAt) +
          '.',
        links: [{ label: 'Chi tiết sự kiện', href: '/events/' + event.slug }],
      };
    }
  } else {
    const artist = await findArtist(db, name, name);
    if (artist) {
      const profile = await db.artist.findFirst({
        where: { id: artist.id, isPublished: true },
        select: { biography: true },
      });
      const fact = profile?.biography.match(
        kind === 'birth'
          ? /\bsinh (?:ngày |năm )?(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4})\b/i
          : /thành lập (?:vào )?(?:ngày |năm )?(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4})\b/i,
      );
      if (fact && fold(artist.name) === fold(name))
        return {
          answer: artist.name + ' ' + fact[0] + '.',
          links: [{ label: artist.name, href: '/artists/' + artist.slug }],
        };
    }
  }

  if (process.env.OPENAI_MUSIC_WEB_SEARCH === 'false' || signal.aborted) return;
  progress('Tôi đang đối chiếu ngày tháng trên Wikidata…');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(7000)]);
  try {
    const matches = search.parse(
      await wikidata(
        { action: 'wbsearchentities', language: 'vi', uselang: 'vi', search: name, limit: '3' },
        deadline,
      ),
    );
    const item = matches.search.find((r) => r.label && fold(r.label) === fold(name));
    if (!item) return;
    const raw = await wikidata(
      { action: 'wbgetentities', ids: item.id, props: 'claims' },
      deadline,
    );
    const data = z.object({ entities: z.record(z.string(), z.object({ claims })) }).parse(raw)
      .entities[item.id]?.claims;
    if (!data) return;
    const ids = (prop: string) =>
      values(data, prop).map((v) => z.object({ id: z.string() }).safeParse(v).data?.id);
    const type = ids('P31');
    if (kind === 'birth' && !type.includes('Q5')) return;
    const tags = kind === 'birth' ? ids('P106') : type;
    if (!kinds[kind].some((tag) => tags.includes(tag))) return;
    const when = date(data, { birth: 'P569', band: 'P571', tour: 'P580' }[kind]);
    const end = kind === 'tour' ? date(data, 'P582') : undefined;
    if (!when || (kind === 'tour' && !end)) return;
    const fact =
      kind === 'birth'
        ? 'sinh vào ' + when
        : kind === 'band'
          ? 'thành lập vào ' + when
          : 'diễn ra từ ' + when + ' đến ' + end;
    return {
      answer: item.label + ' ' + fact + ' [1].',
      links: [{ label: '[1] Wikidata', href: 'https://www.wikidata.org/wiki/' + item.id }],
    };
  } catch {
    return;
  }
}
