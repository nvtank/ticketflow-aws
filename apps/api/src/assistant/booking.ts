import type { DatabaseService } from '../database/database.service';
import { type Memory, type Preferences, preferenceSchema } from './conversation';
import { findArtist, localDate } from './lookup';
import { type planQuestion, redact } from './model';
import { pageLink } from './navigation';
import { namedEvents, preferences, quantity, recommend, titleMatches } from './search';

type Plan = Awaited<ReturnType<typeof planQuestion>>;
const recall =
  /\b(nhu cu|lan truoc|hom truoc|luc truoc|hom qua|hoi thoai cu|nhu lan|thuong (mua|dat)|so thich cua toi)\b/;
export function priorSearch(q: string, memory: Memory) {
  return recall.test(q) ? (memory.past?.[0] ?? memory.preferences) : memory.preferences;
}
export function bookingIntent(q: string, memory: Memory) {
  if (/\b(khong|dung|thoi|chua) (muon )?(mua|dat|giu|vao|chon)\b/.test(q)) return false;
  if (
    /\b(mua|dat|book|san|lay|giu|chon)\b.*\b(ve|ghe|cho ngoi|concert|show|su kien|ticket)\b|\b(vao|mo|den|xin link|dua.*vao) (phong cho|hang doi|so do|trang dat ve)\b/.test(
      q,
    )
  )
    return true;
  if (quantity(q) !== undefined) return true;
  return (
    !!priorSearch(q, memory) &&
    (recall.test(q) ||
      /^(?:\d{1,2}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)[.! ]*$|\b(ghe|gia|vip|standard|ben canh|hang doi|xep hang|ngan sach|re hon|dat di|mua di|chon|cai (dau|thu)|doi (thanh|sang)|tang len|giam con|so do)\b/.test(
        q,
      ) ||
      Number.isFinite(preferences(q).budget))
  );
}

function followupCount(q: string, prior?: Preferences) {
  const supplied = quantity(q);
  if (supplied !== undefined || !prior) return supplied;
  const n = q.match(
    /^(?:(?:cho (?:toi|minh)|doi thanh|tang len|giam con) )?(\d{1,2}|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)(?: thoi| nhe)?[.! ]*$/,
  )?.[1];
  if (n) return quantity(n + ' ve');
}
export function selectedOption(q: string, prior?: Preferences) {
  const ordinal = q.match(
    /\b(?:cai|show|su kien|concert|lua chon|phuong an|chon|dem) (?:thu |so )?(dau tien|dau|nhat|hai|ba|[123])\b/,
  )?.[1];
  if (!ordinal || /\bchon [123] (?:ve|ghe|nguoi)\b/.test(q)) return;
  return prior?.options?.[({ hai: 2, ba: 3 }[ordinal] ?? (Number(ordinal) || 1)) - 1];
}

export async function booking(
  db: DatabaseService,
  role: string,
  q: string,
  memory: Memory,
  plan?: Plan,
) {
  const prior = priorSearch(q, memory);
  const now = new Date();
  const [catalog, performer] = await Promise.all([
    db.event.findMany({
      where: { status: 'PUBLISHED', startsAt: { gt: now }, organization: { status: 'APPROVED' } },
      select: {
        id: true,
        title: true,
        slug: true,
        salesStartAt: true,
        salesEndAt: true,
        waitingRoomEnabled: true,
        maxTicketsPerOrder: true,
      },
      orderBy: { startsAt: 'asc' },
    }),
    findArtist(db, q, plan?.artist),
  ]);
  const named = namedEvents(catalog, q);
  const option = selectedOption(q, prior);
  const explicitlyNew =
    q === 'tim concert' ||
    /\b(concert|show|su kien|nghe si) khac\b|\b(tim lai tu dau|bo loc)\b/.test(q);
  const changed =
    explicitlyNew ||
    !!(performer && performer.name !== prior?.artist) ||
    !!(named.length && prior?.eventTitle && !named.some((e) => titleMatches(e, prior.eventTitle!)));
  const same = changed ? undefined : prior;
  const count =
    followupCount(q, prior) ?? plan?.count ?? (explicitlyNew ? undefined : prior?.count) ?? 1;
  const local = preferences(q, count);
  const section =
    q.match(/\b(vip|standard|gold|silver|premium|platinum|regular|diamond)\b/)?.[1] ??
    same?.section;
  const city = local.city ?? plan?.city ?? same?.city;
  const budget = /bo (?:gioi han|ngan sach)|khong gioi han/.test(q)
    ? undefined
    : Number.isFinite(local.budget)
      ? local.budget
      : (plan?.budget ?? same?.budget);
  const genre = plan?.genre ?? (/chill|ballad/.test(q) ? 'chill' : same?.genre);
  const artist =
    performer ??
    (!named.length && same?.artist ? await findArtist(db, '', same.artist) : undefined);
  const typedTitle = redact(q)
    .match(/\b(?:concert|show|su kien)\s+([a-z0-9]+(?: [a-z0-9]+){0,6})/)?.[1]
    ?.split(
      /\s+(?:o|tai|cho|voi|gia|hang|khu|vao|ngay|luc|nhe|di|duoi|tren|tong|lien|\d+ ve)\b/,
    )[0];
  const missing =
    !named.length &&
    !performer &&
    typedTitle &&
    !/^(?:o|tai|nao|gi|khac|vua|nhac|ma|tren|gan|duoi|cho|nay|do|thu|dau|hay|re|moi|chill|sap|dang|den|vui|cua|toi|minh|theo|co)\b/.test(
      typedTitle,
    )
      ? typedTitle
      : undefined;
  const explicitTitle =
    named.length === 1 ? named[0]!.title : (option ?? missing ?? plan?.eventTitle);
  const title = explicitTitle || (!performer && !named.length ? same?.eventTitle : undefined);
  const matches = named.length ? named : title ? catalog.filter((e) => titleMatches(e, title)) : [];
  const eventTitle = matches.length === 1 ? matches[0]!.title : title;
  const context: Preferences = preferenceSchema.parse({
    eventTitle,
    count,
    city,
    budget,
    genre,
    section,
    artist: artist?.name,
  });
  const links = [pageLink(role, 'events')!];
  if (count < 1 || count > 10)
    return {
      context,
      links,
      answer: 'Số vé mỗi đơn phải từ 1 đến 10 tùy sự kiện. Bạn hãy giảm hoặc điều chỉnh số lượng.',
    };
  if ((title && !matches.length) || (!named.length && plan?.artist && !artist))
    return {
      context,
      links,
      answer:
        'Tôi chưa tìm thấy sự kiện sắp diễn ra khớp với “' +
        (title || plan?.artist) +
        '”. Bạn có thể kiểm tra lại tên trong danh sách sự kiện.',
    };
  const canBook = role === 'CUSTOMER' || role === 'GUEST';
  const specific = matches.length === 1 ? matches[0] : undefined;
  if (specific) {
    const href = '/events/' + specific.slug;
    const details = [{ href, label: 'Xem ' + specific.title }];
    if (specific.salesStartAt > now || specific.salesEndAt <= now)
      return {
        context,
        links: details,
        answer:
          specific.title +
          (specific.salesStartAt > now
            ? ' mở bán lúc ' + localDate(specific.salesStartAt) + '.'
            : ' đã đóng bán vé.'),
      };
    if (specific.maxTicketsPerOrder < count)
      return {
        context,
        links: details,
        answer:
          specific.title +
          ' cho phép tối đa ' +
          specific.maxTicketsPerOrder +
          ' vé mỗi đơn. Bạn đang yêu cầu ' +
          count +
          ' vé.',
      };
    if (canBook)
      links.unshift({
        href: href + '/booking',
        label: specific.waitingRoomEnabled ? 'Mở phòng chờ' : 'Xem sơ đồ ghế',
      });
    else
      return {
        context,
        links: details,
        answer:
          'Bạn có thể xem thông tin ' +
          specific.title +
          '. Chỉ tài khoản khán giả mới được đặt vé.',
      };
  }
  const cards = await recommend(db, q, {
    ...context,
    artistId: named.length && !plan?.artist ? undefined : artist?.id,
    eventIds: matches.length ? matches.map((m) => m.id) : undefined,
  });
  context.options = cards.map((card) => card.title);
  const best = cards[0];
  if (!best)
    return {
      context,
      links,
      answer:
        'Chưa tìm được ' +
        count +
        ' ghế' +
        (count > 1 ? ' liền nhau' : '') +
        (section ? ' hạng ' + section.toUpperCase() : '') +
        (eventTitle ? ' cho ' + eventTitle : '') +
        (budget !== undefined ? ' trong ngân sách ' + budget.toLocaleString('vi-VN') + ' đ' : '') +
        '. Bạn có thể đổi khu vực hoặc số vé.',
    };
  if (!canBook)
    return {
      context,
      cards,
      answer: 'Đây là các sự kiện phù hợp. Để đặt vé, bạn cần sử dụng tài khoản khán giả.',
    };
  if (prior?.eventTitle === best.title && prior.count === count && !recall.test(q)) {
    return {
      cards,
      context,
      answer:
        best.title +
        ' vẫn còn ' +
        count +
        ' vé phù hợp. ' +
        (best.waitingRoomEnabled
          ? 'Bấm “Mở phòng chờ” bên dưới rồi vào hàng đợi để chọn ghế.'
          : 'Bấm “Chọn ghế” bên dưới để xem sơ đồ và xác nhận giữ chỗ.'),
    };
  }
  const intro =
    cards.length > 1 ? 'Tôi tìm được ' + cards.length + ' lựa chọn cho ' + count + ' vé. ' : '';
  const instruction = best.waitingRoomEnabled
    ? 'Mở phòng chờ, bấm “Vào hàng đợi” rồi chọn hoặc đổi ghế khi đến lượt.'
    : 'Mở sơ đồ để chọn hoặc đổi ghế và xác nhận giữ chỗ.';
  return {
    cards,
    context,
    answer:
      intro +
      best.title +
      ' · ' +
      count +
      ' vé ' +
      best.section +
      ' · ' +
      best.total.toLocaleString('vi-VN') +
      ' đ.\n' +
      'Gợi ý ' +
      best.chosen.join(', ') +
      ', chưa giữ ghế. ' +
      (role === 'GUEST' ? 'Đăng nhập tài khoản khán giả để tiếp tục. ' : '') +
      instruction,
  };
}
