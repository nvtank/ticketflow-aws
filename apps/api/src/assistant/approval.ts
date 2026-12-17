import type { DatabaseService } from '../database/database.service';
import { fold } from './search';

function words(value: string) {
  return fold(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Separate the admin's own explanation before matching names. Never generate a review reason.
export function approvalRequest(question: string, intent?: string) {
  const input = question.normalize('NFC').trim();
  const marker =
    /(?:^|[\s,;:–—-])(?:l[ýy] do(?: l[àa])?|b[ởo]i v[ìi]|v[ìi])(?=[\s:,-])[\s:,-]*/iu.exec(input);
  const reason = marker ? input.slice(marker.index + marker[0].length).trim() : '';
  const q = words(marker ? input.slice(0, marker.index) : input);
  if (
    !/\b(duyet|approve|chap thuan|thong qua)\b/.test(q) ||
    /\b(khong|dung (?:phe )?duyet|khoi|chua|tu choi|huy|tat ca|toan bo|het|hang loat|bao nhieu|danh sach|da (?:phe )?duyet|cach duyet|cho duyet|thong ke|tong so)\b/.test(
      q,
    )
  )
    return;
  const request = q.match(
    /^(?:(?:hay|nho|lam on|tu dong|giup toi|ban)\s+)*(?:phe duyet|duyet|approve|chap thuan|thong qua)\s+(?:(?:giup|cho|ho) (?:tao|t|minh|toi) )?(.+)$/,
  );
  const typed = request?.[1]
    ?.replace(/(?: (?:cho|giup|ho) (?:tao|t|toi|minh))?(?: (?:nhe|nha|di))?$/, '')
    .trim();
  const modelName = intent?.match(/^approve(?:Event|Organization|Named)\|(.+)$/)?.[1];
  const phrase = modelName ? words(modelName) : '';
  const label = typed ?? (phrase && (' ' + q + ' ').includes(' ' + phrase + ' ') ? phrase : '');
  const org = /^(?:ban to chuc|to chuc|btc|don vi|organizer|organization)(?: |$)/;
  const event = /^(?:su kien|event|concert|show)(?: |$)/;
  const kind = org.test(label) ? 'organization' : event.test(label) ? 'event' : 'either';
  const target = label.replace(kind === 'organization' ? org : event, '').trim();
  if (!target || /^(nay|do|no|cac su kien|cac to chuc)$/.test(target)) return;
  return { target, reason, kind };
}

export async function organizationPreview(db: DatabaseService, target: string) {
  const pending = await db.organization.findMany({
    where: { status: 'PENDING' },
    select: {
      id: true,
      name: true,
      slug: true,
      updatedAt: true,
      _count: { select: { members: true, events: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const exact = pending.filter((o) => words(o.name) === target || words(o.slug) === target);
  return (
    exact.length
      ? exact
      : pending.filter((o) =>
          [o.name, o.slug].some((v) => (' ' + words(v) + ' ').includes(' ' + target + ' ')),
        )
  ).slice(0, 6);
}

export async function approvalPreview(db: DatabaseService, target: string) {
  if (!target) return [];
  const pending = await db.event.findMany({
    where: { status: 'PENDING_APPROVAL' },
    select: {
      id: true,
      title: true,
      slug: true,
      startsAt: true,
      updatedAt: true,
      organization: { select: { name: true } },
      venue: { select: { name: true, city: true } },
    },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
  });
  const exact = pending.filter((e) => words(e.title) === target || words(e.slug) === target);
  const matches = exact.length
    ? exact
    : pending.filter((e) =>
        [e.title, e.slug].some((v) => (' ' + words(v) + ' ').includes(' ' + target + ' ')),
      );
  return matches.slice(0, 6);
}
