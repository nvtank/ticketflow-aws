import { assistantPages } from '@tixflow/shared';
import type { Principal } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { approvalPreview, approvalRequest, organizationPreview } from './approval';
import { booking, bookingIntent, priorSearch } from './booking';
import type { Memory, Preferences } from './conversation';
import { guideAnswer, guideFacts, guideTopic } from './guide';
import { allowedTables, findArtist, localDate, lookup, lookupSchema } from './lookup';
import { musicDate } from './music-dates';
import { musicAnswer, musicOnly } from './music';
import { composeReply, planQuestion } from './model';
import { denied, navigate, pageLink, requestedPage, type PageLink } from './navigation';
import { routeQuestion, unsafeQuestion } from './scope';
import { artistSchedule, fold, namedEvents, preferences, type recommend } from './search';

export type Reply = {
  answer: string;
  links?: PageLink[];
  cards?: Awaited<ReturnType<typeof recommend>>;
  schedule?: Awaited<ReturnType<typeof artistSchedule>>;
  context?: Preferences;
  chart?: boolean;
  staff?: boolean;
  tool?: string;
  approvals?: unknown[];
  approvalReason?: string;
  accounts?: unknown;
};

const forms = {
  createEvent: ['create', 'Điền thông tin sự kiện để tạo bản nháp.'],
  changePrice: ['manage', 'Chọn sự kiện, hạng vé và kiểm tra giá mới trước khi xác nhận.'],
  assignStaff: ['manage', 'Chọn sự kiện và nhập email nhân viên cần phân công.'],
  submitEvent: ['manage', 'Chọn bản nháp để kiểm tra và gửi xét duyệt.'],
  verifyTicket: ['scan', 'Chọn sự kiện được phân công và kiểm tra vé trong biểu mẫu.'],
  refundOrder: ['refunds', 'Chọn đơn đủ điều kiện và nhập lý do hoàn tiền.'],
} as const;
const reports = {
  pendingEvents: 'PENDING_APPROVAL',
  publishedEvents: 'PUBLISHED',
  rejectedEvents: 'REJECTED',
  allEvents: undefined,
} as const;
const reportNames = {
  pendingEvents: 'sự kiện chờ duyệt',
  publishedEvents: 'sự kiện đã công bố',
  rejectedEvents: 'sự kiện bị từ chối',
  allEvents: 'sự kiện',
} as const;

export async function respond(
  db: DatabaseService,
  p: Principal | undefined,
  question: string,
  memory: Memory,
  signal: AbortSignal,
  progress: (text: string) => void,
  slug?: string,
): Promise<Reply> {
  const role = p?.user.role ?? 'GUEST';
  const previous = memory.history.at(-1)?.question;
  const q = fold(question.normalize('NFKC').replace(/\p{Cf}/gu, ''))
    .replace(/\s+/g, ' ')
    .trim();
  const links = (...keys: string[]) => keys.flatMap((key) => pageLink(role, key) ?? []);
  const refuse = { ...musicOnly, links: links('guide') };
  if (unsafeQuestion(q)) return refuse;
  if (
    role !== 'ORGANIZER' &&
    /\b(tao (su kien|concert|show)|phan cong (staff|nhan vien)|chinh gia ve|gui su kien (xet )?duyet)\b/.test(
      q,
    )
  )
    return { answer: denied };
  const detail =
    /\b(dia diem|dia chi|may gio|dien ra|ngay nao|bao gio mo ban|binh luan|danh gia|xem chi tiet)\b/.test(
      q,
    );
  if (detail && !/\b(mua|dat|duyet|doanh thu|ban duoc)\b/.test(q)) {
    const shows = await db.event.findMany({
      where: {
        status: 'PUBLISHED',
        startsAt: { gt: new Date() },
        organization: { status: 'APPROVED' },
      },
      select: {
        title: true,
        slug: true,
        startsAt: true,
        salesStartAt: true,
        venue: { select: { name: true, address: true, city: true } },
      },
    });
    const matched = namedEvents(shows, question);
    const prior = priorSearch(q, memory);
    const followUp =
      /\b(nay|do|dang xem|o day|hien tai)\b/.test(q) ||
      (/^(may gio|ngay nao|dia diem|dia chi|bao gio|khi nao)/.test(q) && q.split(' ').length < 6);
    const event =
      matched.length === 1
        ? matched[0]
        : !matched.length && followUp
          ? (shows.find((e) => e.slug === slug) ?? shows.find((e) => e.title === prior?.eventTitle))
          : undefined;
    if (event) {
      const suffix = q.includes('binh luan')
        ? '#comments'
        : q.includes('danh gia')
          ? '#reviews'
          : '';
      const label =
        suffix === '#comments'
          ? 'Mở bình luận'
          : suffix === '#reviews'
            ? 'Xem đánh giá'
            : 'Chi tiết sự kiện';
      const time = q.includes('mo ban')
        ? ' mở bán lúc ' + localDate(event.salesStartAt)
        : ' diễn ra lúc ' + localDate(event.startsAt);
      return {
        answer:
          event.title +
          time +
          '.\n' +
          [event.venue.name, event.venue.address, event.venue.city].join(', '),
        links: [{ label, href: '/events/' + event.slug + suffix }],
        context: { ...(prior?.eventTitle === event.title ? prior : {}), eventTitle: event.title },
      };
    }
  }
  if (
    /\b(ban (lam|giup|co the)|cac (chuc nang|tinh nang)|thao tac nao|quyen cua toi)\b/.test(q) &&
    /\b(gi|nao|tinh nang|chuc nang|quyen)\b/.test(q)
  )
    return {
      answer: 'Các chức năng bạn có thể mở với vai trò hiện tại.',
      links: links(...Object.keys(assistantPages(role))),
    };
  const page = requestedPage(q, role);
  if (page) return navigate(db, p, page, question);
  const baseline = routeQuestion(question, role, undefined, previous);
  const wantsQueue =
    /\b(vao|mo|den|dua.*vao|xin link) (hang doi|phong cho|so do)\b/.test(q) &&
    !/\b(la gi|tai sao|vi sao|the nao|lam sao|de lam gi|bao lau|co mat|khong)\b/.test(q);
  const direct =
    (baseline !== 'guide' || wantsQueue) &&
    bookingIntent(q, memory) &&
    !/\b(duyet|doanh thu|nguoi dung|phan cong|hoan tien|bao nhieu ve da ban)\b/.test(q) &&
    !Object.hasOwn(forms, baseline);
  const tables = allowedTables(p);
  const simple =
    direct ||
    baseline === 'greeting' ||
    baseline === 'guide' ||
    Object.hasOwn(forms, baseline) ||
    baseline === 'staff' ||
    baseline === 'users' ||
    baseline === 'denied' ||
    baseline === 'usersDenied' ||
    baseline.startsWith('approve') ||
    /^((bieu do )?doanh thu|to chuc cho duyet|su kien cho duyet|tim concert)$/.test(q);
  const plan = simple
    ? undefined
    : await planQuestion(question, role, signal, previous, tables, memory);
  if (!simple && !plan) {
    const dateReply = await musicDate(db, question, signal, progress);
    if (dateReply) return dateReply;
    if (
      /\b(nghe si|ca si|tieu su|album|bai hat|ca khuc|setlist|nhom nhac|grammy|ban nhac|tac pham|luu dien)\b/.test(
        q,
      ) &&
      !/\b(mua|dat|gia ve|tim ve)\b/.test(q)
    )
      return {
        answer: 'Tôi chưa xác minh được thông tin âm nhạc này. Bạn hãy thử lại sau.',
        links: links('artists'),
      };
  }
  if (plan?.intent === 'navigate' && plan.page)
    return navigate(db, p, plan.page, question, plan.eventTitle ?? undefined);
  const intent =
    plan?.intent === 'approveNamed' ? 'approveNamed|' + (plan.target ?? '') : plan?.intent;
  const action = direct ? 'search' : routeQuestion(question, role, intent, previous);
  if (action === 'denied' || action === 'usersDenied') return { answer: denied };
  const publicQuestion =
    !direct &&
    !/\b(tickflow|gia ve|mua ve|dat ve|con ve|ghe|thanh toan|doanh thu|duyet|don hang)\b/.test(q);
  if (
    plan &&
    publicQuestion &&
    (action === 'lookup' || action === 'search') &&
    /\b(ngay dien|bieu dien khi nao|setlist|lineup|doi hinh|album|tieu su|ca khuc|bai hat|ngay sinh|giai thuong|sang tac|phat hanh|ra mat|luu dien|thanh vien nhom)\b/.test(
      q,
    )
  ) {
    return musicAnswer(db, question, plan, signal, progress);
  }
  if (action === 'music' && plan) return musicAnswer(db, question, plan, signal, progress);
  if (action === 'greeting')
    return {
      answer:
        'Chào bạn! Bạn có thể hỏi tôi về nghệ sĩ, âm nhạc, lịch concert và cách đặt vé trên TickFlow.',
      links: links('events', 'tickets', 'dashboard'),
    };
  if (action === 'guide') {
    const topic = guideTopic(question, plan?.topic, previous);
    return {
      answer: guideAnswer(topic, q),
      links: links(
        'guide',
        topic === 'entry' ? 'tickets' : topic === 'payment' ? 'checkout' : 'events',
      ),
    };
  }
  if (Object.hasOwn(forms, action)) {
    const [key, answer] = forms[action as keyof typeof forms];
    return { answer, tool: action, links: links(key) };
  }
  if (role === 'ADMIN') {
    if (action === 'approveEvent' || action === 'approveNamed') {
      const request = approvalRequest(question, intent);
      if (!request)
        return {
          answer: 'Hãy chọn hồ sơ chờ duyệt để xem chi tiết.',
          links: links('manage', 'organizations'),
        };
      const [events, orgs] = await Promise.all([
        request.kind !== 'organization' ? approvalPreview(db, request.target) : [],
        request.kind !== 'event' ? organizationPreview(db, request.target) : [],
      ]);
      const matches = [
        ...orgs.map((o) => ({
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
      return {
        answer: !matches.length
          ? 'Không có hồ sơ chờ duyệt khớp với tên này.'
          : matches.length > 5
            ? 'Có nhiều hồ sơ trùng tên. Hãy nhập tên đầy đủ hoặc mã đường dẫn.'
            : 'Kiểm tra hồ sơ bên dưới trước khi xác nhận duyệt.',
        approvals: matches.length <= 5 ? matches : [],
        approvalReason: orgs.length ? request.reason : undefined,
        links: links('manage', 'organizations'),
      };
    }
    if (action === 'users') {
      const [total, recent] = await Promise.all([
        db.user.count(),
        db.user.findMany({
          select: { name: true, role: true, isActive: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);
      return {
        answer: 'Có ' + total + ' tài khoản trên TickFlow.',
        accounts: { total, recent },
        links: links('users'),
      };
    }
    if (action === 'pendingOrganizations') {
      const total = await db.organization.count({ where: { status: 'PENDING' } });
      return { answer: 'Có ' + total + ' tổ chức chờ duyệt.', links: links('organizations') };
    }
    if (Object.hasOwn(reports, action)) {
      const key = action as keyof typeof reports;
      const total = await db.event.count({ where: { status: reports[key] } });
      return { answer: 'Có ' + total + ' ' + reportNames[key] + '.', links: links('manage') };
    }
  }
  if (action === 'chart')
    return {
      answer: 'Đây là biểu đồ doanh thu trong phạm vi bạn quản lý.',
      chart: true,
      links: links('dashboard', 'analytics'),
    };
  if (action === 'staff')
    return {
      answer: 'Lịch phân công và lượt vào cổng của bạn.',
      staff: true,
      links: links('dashboard'),
    };
  if (
    action === 'artistSchedule' ||
    (action === 'search' &&
      /lich (bieu dien|dien|show)|show nao|cac show|bieu dien o dau|concert nao/.test(q))
  ) {
    const artist = await findArtist(db, q, plan?.artist ?? memory.preferences?.artist);
    if (artist) {
      const city =
        preferences(q).city ?? (plan?.city ? fold(plan.city).replace(/^tp\.?\s+/, '') : undefined);
      const schedule = (await artistSchedule(db, artist.id)).filter(
        (e) => !city || fold(e.venue.city).includes(city),
      );
      if (!schedule.length && plan && publicQuestion)
        return musicAnswer(db, question, plan, signal, progress, true);
      return {
        answer: schedule.length
          ? artist.name + ' có ' + schedule.length + ' lịch diễn phù hợp.'
          : 'Chưa thấy lịch diễn phù hợp của ' + artist.name + '.',
        links: [{ label: 'Trang nghệ sĩ ' + artist.name, href: '/artists/' + artist.slug }],
        schedule,
        context: { artist: artist.name, city, options: schedule.slice(0, 12).map((e) => e.title) },
      };
    }
    if (plan && publicQuestion && (action === 'artistSchedule' || !!plan.artist))
      return musicAnswer(db, question, plan, signal, progress, true);
    if (action === 'artistSchedule')
      return { answer: 'Tôi chưa tìm thấy nghệ sĩ này.', links: links('artists') };
  }
  if (action === 'search') {
    const event =
      slug && /\b(nay|dang xem|o day|hien tai)\b/.test(q)
        ? await db.event.findFirst({
            where: { slug, status: 'PUBLISHED', organization: { status: 'APPROVED' } },
            select: { title: true },
          })
        : undefined;
    const prior = priorSearch(q, memory);
    const pageTitle =
      event?.title ??
      (prior?.options?.length === 1 && !/khac|tim concert/.test(q) ? prior.options[0] : undefined);
    return booking(
      db,
      role,
      q,
      memory,
      pageTitle && !plan?.eventTitle ? { ...plan, intent: 'search', eventTitle: pageTitle } : plan,
    );
  }
  if (action === 'refuse' || action === 'clarify') {
    if (!plan && memory.preferences && q.length < 100) {
      const events = await db.event.findMany({
        where: {
          status: 'PUBLISHED',
          organization: { status: 'APPROVED' },
          startsAt: { gt: new Date() },
        },
        select: { title: true, slug: true },
      });
      if (namedEvents(events, q).length) return booking(db, role, q, memory);
    }
    if (action === 'refuse') return refuse;
    return {
      answer: 'Bạn muốn hỏi về nghệ sĩ, concert hay thao tác nào trên TickFlow?',
      links: links('events', 'artists', 'guide'),
    };
  }
  const read = async (query: unknown) => {
    progress('Tôi đang tra cứu dữ liệu trên TickFlow…');
    return lookup(db, p, query);
  };
  const query = lookupSchema.safeParse(plan?.query).data;
  if (query && !tables.includes(query.table)) return { answer: denied };
  const data = query ? await read(query) : undefined;
  const answer = await composeReply(
    {
      question,
      role,
      previous,
      history: memory.history,
      preferences: memory.preferences,
      action,
      tables,
      facts: { today: localDate(new Date()), data, query, product: guideFacts },
    },
    signal,
    () => progress('Tôi đang kiểm tra kết quả…'),
    read,
  );
  const destination =
    query &&
    {
      myTickets: 'tickets',
      artists: 'artists',
      artistShows: 'artists',
      shows: 'events',
      inventory: 'events',
      managedShows: 'manage',
      assignedShows: 'dashboard',
      paidSales: 'dashboard',
      organizations: 'organizations',
      userCounts: 'users',
    }[query.table];
  return {
    answer:
      answer ?? 'Tôi chưa xác minh được kết quả chi tiết. Bạn có thể mở trang bên dưới để tra cứu.',
    links: links(destination ?? 'guide'),
  };
}
