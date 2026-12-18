'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  FastForward,
  History,
  SquarePen,
  X,
} from 'lucide-react';
import { z } from 'zod';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Conversations } from './conversations';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { API_PREFIX, assistantPages, musicSource } from '@tixflow/shared';
import { gsap } from '@/lib/gsap';
import { useAuthState } from '@/stores/auth';
import { refreshSession } from '@/lib/auth-session';
import { apiGet } from '@/lib/api-client';
import { analyticsSchema, staffEventsSchema } from '@/lib/reporting';
import { TrendChart } from '@/components/analytics/trend-chart';
import { formatCurrency } from '@/lib/utils';
import { ResizeHandle, useResizablePanel } from './resize-handle';
import { ApprovalCard, type Approval } from './approval-card';
import { ActionPanel, commands, HoldSeats, type Action } from './actions';

import { eventDetailSchema, seatSnapshotSchema } from '@/lib/events';

const attachmentSchema = z.object({
  slug: z.string().regex(/^[\w-]+$/),
  title: z.string(),
  cover: z.string().nullable(),
  date: z.iso.datetime(),
  city: z.string(),
  venue: z.string(),
  offer: z
    .object({ id: z.uuid(), section: z.string(), chosen: z.array(z.string()).min(1) })
    .optional(),
});
type Attachment = z.infer<typeof attachmentSchema>;
const pageLink = z.object({
  href: z
    .string()
    .refine((href) => /^\/(?![/\\])[a-zA-Z0-9_/#-]*$/.test(href) || !!musicSource(href)),
  label: z.string(),
});
const historySchema = z.array(
  z.object({
    id: z.uuid().optional(),
    conversationId: z.uuid().optional(),
    links: z.array(pageLink).nullish(),
    context: z.record(z.string(), z.unknown()).optional(),
    question: z.string(),
    answer: z.string(),
    attachments: z.array(attachmentSchema).nullish(),
  }),
);
const guestKey = 'tickflow:guest-event-turns:v1';
function guestHistory() {
  try {
    return historySchema.parse(JSON.parse(sessionStorage.getItem(guestKey) ?? '[]'));
  } catch {
    return [];
  }
}
function rememberGuest(turn: unknown) {
  try {
    sessionStorage.setItem(
      guestKey,
      JSON.stringify(historySchema.parse([...guestHistory(), turn].slice(-30))),
    );
  } catch {
    /* Storage may be disabled in this browser. */
  }
}
type Show = {
  id: string;
  waitingRoomEnabled: boolean;
  slug: string;
  title: string;
  date: string;
  cover: string | null;
  city: string;
  venue: string;
  section: string;
  price: number;
  chosen: string[];
  initialRow: string;
  seats: { id: string; code: string; free: boolean; row: string }[];
};
function citedAnswer(answer: string, links: Turn['links']) {
  if (!answer || !links?.length) return answer;
  return answer.split(/(\[\d{1,2}\])/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const source = links[Number(part.slice(1, -1)) - 1];
    if (!source || !musicSource(source.href)) return part;
    return (
      <a
        key={i}
        className="tf-citation"
        href={source.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        {source.label}
      </a>
    );
  });
}

type Turn = {
  id?: string;
  conversationId?: string;
  links?: z.infer<typeof pageLink>[] | null;
  attachments?: Attachment[] | null;
  progress?: string;
  tool?: Action;
  question: string;
  answer: string;
  cards?: Show[];
  schedule?: {
    slug: string;
    title: string;
    startsAt: string;
    coverUrl: string | null;
    venue: { name: string; city: string };
  }[];
  chart?: boolean;
  staff?: boolean;
  approvals?: Approval[];
  approvalReason?: string;
  accounts?: {
    total: number;
    recent: {
      name: string;
      role: 'ADMIN' | 'ORGANIZER' | 'STAFF' | 'CUSTOMER';
      isActive: boolean;
    }[];
  };
  notice?: string;
};
function ShowLink({
  show,
  close,
}: {
  show: Pick<Show, 'slug' | 'title' | 'date' | 'cover' | 'city' | 'venue'>;
  close: () => void;
}) {
  return (
    <Link href={'/events/' + show.slug} onClick={close}>
      {show.cover && <span style={{ backgroundImage: 'url("' + encodeURI(show.cover) + '")' }} />}
      <div>
        <strong>{show.title}</strong>
        <small>
          {new Date(show.date).toLocaleString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            dateStyle: 'short',
            timeStyle: 'short',
          })}{' '}
          · {show.city}
        </small>
        <small>{show.venue}</small>
      </div>
    </Link>
  );
}
function SavedEvent({ item, close }: { item: Attachment; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const offer = item.offer;
  const canBook = useAuthState((s) => !s.user || s.user.role === 'CUSTOMER');
  const enabled = !!offer && canBook;
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [enabled]);
  const current = useQuery({
    queryKey: ['assistant-offer', offer?.id],
    enabled: enabled && visible,
    retry: false,
    gcTime: 0,
    queryFn: ({ signal }) =>
      Promise.all([
        apiGet('/events/' + item.slug, eventDetailSchema, { signal, anonymous: true }),
        apiGet('/events/' + offer!.id + '/seats', seatSnapshotSchema, { signal, anonymous: true }),
      ]),
  });
  if (offer && canBook && current.data) {
    const [event, snapshot] = current.data;
    const section = event.sections.find((s) => s.name === offer.section);
    const now = Date.parse(snapshot.serverTime);
    const seats = snapshot.seats
      .filter((s) => s.sectionId === section?.id)
      .map((s) => ({ id: s.id, code: s.code, row: s.rowLabel, free: s.status === 'AVAILABLE' }));
    const first = seats.find((s) => s.code === offer.chosen[0]);
    if (
      event.id === offer.id &&
      section &&
      first &&
      Date.parse(event.salesStartAt) <= now &&
      now < Date.parse(event.salesEndAt) &&
      now < Date.parse(event.startsAt) &&
      offer.chosen.length <= event.maxTicketsPerOrder &&
      offer.chosen.every((code) => seats.some((s) => s.code === code && s.free))
    ) {
      return (
        <Proposal
          key={snapshot.revision}
          close={close}
          show={{
            ...item,
            ...offer,
            price: section.ticketType.priceVnd,
            initialRow: first.row,
            seats,
            waitingRoomEnabled: event.waitingRoomEnabled,
          }}
        />
      );
    }
  }
  return (
    <div ref={ref}>
      <article className="tf-proposal">
        <ShowLink show={item} close={close} />
        {enabled && (
          <small>
            {current.isPending
              ? 'Đang kiểm tra ghế…'
              : 'Mở sự kiện để xem lại giá và ghế còn trống.'}
          </small>
        )}
      </article>
    </div>
  );
}
function Proposal({ show, close }: { show: Show; close: () => void }) {
  const [codes, set] = useState(show.chosen);
  const [row, selectRow] = useState(show.initialRow);
  const seats = show.seats.filter((s) => codes.includes(s.code));
  const canBook = useAuthState((s) => !s.user || s.user.role === 'CUSTOMER');
  const customer = useAuthState((s) => s.user?.role === 'CUSTOMER');
  const href = '/events/' + show.slug;
  return (
    <article className="tf-proposal">
      <ShowLink show={show} close={close} />
      {canBook && (
        <>
          <details>
            <summary>
              <span>
                {show.section} · {codes.join(', ') || 'Chọn ghế'}
              </span>
              <ChevronDown size={16} aria-hidden />
            </summary>
            <small>{formatCurrency(show.price)}/ghế</small>
            <label className="tf-picker">
              Hàng
              <select value={row} onChange={(e) => selectRow(e.target.value)}>
                {[...new Set(show.seats.map((s) => s.row))].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <small>Chạm vào ghế để đổi</small>
            </label>
            <div className="tf-row" aria-label="Hàng ghế đề xuất">
              {show.seats
                .filter((s) => s.row === row)
                .map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    disabled={!s.free}
                    aria-pressed={codes.includes(s.code)}
                    onClick={() =>
                      set((prev) =>
                        prev.includes(s.code)
                          ? prev.filter((c) => c !== s.code)
                          : [...prev, s.code].slice(-show.chosen.length),
                      )
                    }
                  >
                    {s.code}
                  </button>
                ))}
            </div>
          </details>
          <div className="tf-total">
            <strong>{formatCurrency(show.price * seats.length)}</strong>
            {seats.length === show.chosen.length ? (
              <Link
                onClick={close}
                prefetch={false}
                href={href + '/booking?seats=' + seats.map((s) => s.id).join(',')}
              >
                {show.waitingRoomEnabled ? 'Mở phòng chờ' : 'Chọn ghế'} · {seats.length} vé ↗
              </Link>
            ) : (
              <small>Chọn đủ {show.chosen.length} ghế</small>
            )}
          </div>
          {customer && seats.length === show.chosen.length && !show.waitingRoomEnabled && (
            <HoldSeats
              key={seats.map((s) => s.id).join(',')}
              eventId={show.id}
              slug={show.slug}
              codes={codes}
              ids={seats.map((s) => s.id)}
              total={show.price * seats.length}
              close={close}
            />
          )}
        </>
      )}
    </article>
  );
}
function Report({ role, id }: { role: string; id: string }) {
  const report = useQuery({
    queryKey: ['assistant-report', id, role],
    queryFn: async () =>
      role === 'STAFF'
        ? apiGet('/check-in/events', staffEventsSchema)
        : apiGet(
            '/' + role.toLowerCase() + '/dashboard',
            z.object({ trend: analyticsSchema.shape.revenueByDay }),
          ),
  });
  const data = report.data;
  if (!data) return <p>{report.isError ? 'Chưa lấy được báo cáo.' : 'Đang tải báo cáo…'}</p>;
  return 'trend' in data ? (
    <TrendChart sales={data.trend} defaultMetric="revenueVnd" />
  ) : (
    <div>
      {data.items.length
        ? data.items.map((e) => (
            <p key={e.id}>
              {e.title} · {e.checkedIn}/{e.totalTickets} đã vào
            </p>
          ))
        : 'Chưa có lịch phân công.'}
    </div>
  );
}
export default function Chat({ close }: { close: () => void }) {
  const [session, change] = useState({ id: '', n: 0 });
  return (
    <Session
      key={session.n}
      selected={session.id}
      open={(id) => change({ id, n: session.n + 1 })}
      close={close}
    />
  );
}

function Session({
  selected,
  open,
  close,
}: {
  selected: string;
  open: (id: string) => void;
  close: () => void;
}) {
  const pathname = usePathname();
  const [browsing, browse] = useState(false);
  const user = useAuthState((s) => s.user);
  const role = user?.role;
  const [turns, set] = useState<Turn[]>([]);
  const [busy, working] = useState(false);
  const box = useResizablePanel();
  const field = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const skip = useRef(false);
  const follow = useRef(true);

  const history = useInfiniteQuery({
    queryKey: ['assistant-history', user?.id, role, selected],
    initialPageParam: '',
    queryFn: async ({ signal, pageParam }) => {
      if (!user) return guestHistory();
      if (selected === 'new') return [];
      const params = new URLSearchParams();
      if (selected) params.set('conversationId', selected);
      if (pageParam) {
        const [thread, before] = pageParam.split('/');
        params.set('conversationId', thread!);
        params.set('before', before!);
      }
      return apiGet('/assistant/history?' + params, historySchema, { signal });
    },
    getNextPageParam: (last) =>
      last.length === 30 && last[0]?.id ? last[0].conversationId + '/' + last[0].id : undefined,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const saved = history.data?.pages.slice().reverse().flat() ?? [];
  const latest: Turn | undefined = turns.at(-1) ?? saved.at(-1);
  const active =
    turns.find((t) => t.conversationId)?.conversationId ?? saved.at(-1)?.conversationId;
  const loading = history.isPending;
  const actions = [
    ...new Set([
      ...(role ? commands[role] : []),
      ...Object.values(assistantPages(role ?? 'GUEST')).map((page) => page[0]!),
    ]),
  ];
  useEffect(() => {
    const el = box.current!;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      gsap.fromTo(
        el,
        { y: 12, scale: 0.97, autoAlpha: 0 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.24, ease: 'power2.out' },
      );
    field.current?.focus({ preventScroll: true });
    return () => {
      request.current?.abort();
      gsap.killTweensOf(el);
    };
  }, [box]);
  useEffect(() => {
    const el = box.current?.querySelector('.tf-log');
    if (el && (history.data?.pages.length ?? 0) <= 1) {
      const last = el.lastElementChild;
      el.scrollTop =
        turns.length && last
          ? el.scrollTop + last.getBoundingClientRect().top - el.getBoundingClientRect().top - 10
          : el.scrollHeight;
    }
  }, [box, turns.length, history.data]);
  useEffect(() => {
    const log = box.current?.querySelector('.tf-log');
    if (!log || !latest?.answer || !follow.current) return;
    const paragraph = log.lastElementChild?.querySelector('.tf-answer');
    if (!paragraph) return;
    const overflow =
      paragraph.getBoundingClientRect().bottom - log.getBoundingClientRect().bottom + 20;
    if (overflow > 0) log.scrollTop += overflow;
  }, [box, latest?.answer, busy]);
  async function ask(question: string) {
    if (busy || loading || !question.trim()) return;
    const ctrl = new AbortController();
    request.current = ctrl;
    skip.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    follow.current = true;
    working(true);
    set((prev) => [...prev, { question, answer: '' }]);
    if (field.current) field.current.value = '';
    const update = (patch: Partial<Turn> & { delta?: string }) =>
      set((prev) =>
        prev.map((t, i) =>
          i === prev.length - 1 ? { ...t, ...patch, answer: t.answer + (patch.delta ?? '') } : t,
        ),
      );
    try {
      const send = () => {
        const auth = useAuthState.getState();
        if (auth.user?.id !== user?.id || auth.user?.role !== role) throw Error();
        return fetch(API_PREFIX + '/assistant/' + (user ? 'chat' : 'guest'), {
          method: 'POST',
          signal: ctrl.signal,
          body: JSON.stringify({
            question,
            eventSlug: pathname.match(/^\/events\/([a-z0-9_-]+)(?:\/booking)?$/i)?.[1],
            conversationId: user ? active : undefined,
            history: user
              ? undefined
              : guestHistory()
                  .slice(-8)
                  .map(({ question, answer, context }) => ({ question, answer, context })),
          }),
          headers: {
            'Content-Type': 'application/json',
            ...(user ? { Authorization: 'Bearer ' + auth.accessToken } : {}),
          },
        });
      };
      let res = await send();
      if (res.status === 401 && user) {
        await refreshSession();
        res = await send();
      }
      if (!res.ok || !res.body) throw Error();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (pending + value).split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) {
          if (!line) continue;
          const { delta, guest, ...data } = JSON.parse(line) as Partial<Turn> & {
            delta?: string;
            guest?: unknown;
          };
          if (data.links) data.links = z.array(pageLink).safeParse(data.links).data;
          if (!delta) {
            update(data);
            continue;
          }
          if (!user && guest) rememberGuest(guest);
          // Pace only new replies. Keep Vietnamese words, spaces and line breaks intact.
          const chunks = delta.match(/(?:\S+\s*){1,2}/gu) ?? [delta];
          for (let i = 0; i < chunks.length; i++) {
            if (ctrl.signal.aborted) return;
            if (skip.current || document.hidden) {
              update({ delta: chunks.slice(i).join('') });
              break;
            }
            const chunk = chunks[i]!;
            update({ delta: chunk });
            if (i < chunks.length - 1)
              await new Promise((resolve) =>
                setTimeout(resolve, chunk.includes('\n') ? 145 : /[.!?]\s*$/.test(chunk) ? 95 : 48),
              );
          }
        }
      }
    } catch {
      update({ notice: 'Chưa nhận được phản hồi đầy đủ. Vui lòng thử lại.' });
    } finally {
      working(false);
    }
  }
  const prompt =
    role === 'ADMIN' || role === 'ORGANIZER'
      ? 'Biểu đồ doanh thu'
      : role === 'STAFF'
        ? 'Check-in sự kiện được phân công'
        : 'Nhạc chill ở Hà Nội, 2 người, 2 triệu';
  return (
    <div
      ref={box}
      className="tf-chat"
      role="dialog"
      aria-label="TickFlow AI"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (browsing) browse(false);
          else close();
        }
      }}
    >
      <header>
        <ResizeHandle panel={box} />
        <strong>
          TickFlow <em>AI</em>
        </strong>
        {!browsing && (
          <select
            className="tf-tools"
            aria-label="Thao tác theo vai trò"
            disabled={loading || busy}
            value=""
            onChange={(e) => void ask(e.target.value)}
          >
            <option value="" disabled>
              Thao tác
            </option>
            {actions.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        )}
        {user && (
          <button
            aria-label="Lịch sử trò chuyện"
            title="Lịch sử trò chuyện"
            aria-pressed={browsing}
            disabled={busy || loading}
            onClick={() => browse(!browsing)}
          >
            <History size={18} />
          </button>
        )}
        <button
          aria-label="Cuộc trò chuyện mới"
          title="Cuộc trò chuyện mới"
          disabled={busy}
          onClick={() => {
            if (!user) {
              try {
                sessionStorage.removeItem(guestKey);
              } catch {
                /* Browser storage disabled. */
              }
            }
            open('new');
          }}
        >
          <SquarePen size={17} />
        </button>
        <button onClick={close} aria-label="Đóng trợ lý">
          <X size={20} />
        </button>
      </header>
      {browsing && user && (
        <Conversations
          owner={user.id + user.role}
          active={active}
          open={open}
          back={() => browse(false)}
        />
      )}
      <div
        hidden={browsing}
        className="tf-log"
        aria-live="polite"
        aria-busy={busy}
        onScroll={(e) => {
          const log = e.currentTarget;
          follow.current = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
        }}
      >
        {loading ? 'Đang tải hội thoại…' : null}
        {history.isError && <small>Chưa tải được lịch sử.</small>}
        {history.hasNextPage && (
          <button
            className="tf-prompt"
            disabled={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            Xem tin nhắn cũ hơn
          </button>
        )}
        {!loading && !saved.length && !turns.length && (
          <div className="tf-hello">
            <h2>Chào bạn!</h2>
            <p>
              Tôi là TickFlow AI.{' '}
              {role === 'ADMIN'
                ? 'Tôi có thể giúp bạn duyệt hồ sơ và xem báo cáo doanh thu.'
                : role === 'ORGANIZER'
                  ? 'Tôi có thể giúp bạn tạo sự kiện, phân công nhân viên và theo dõi doanh thu.'
                  : role === 'STAFF'
                    ? 'Tôi có thể giúp bạn xem lịch phân công và kiểm tra vé tại cổng.'
                    : 'Bạn có thể hỏi về nghệ sĩ, lịch diễn, bài hát hoặc nhờ tôi tìm concert và chọn ghế. Tôi có thể tra thêm nguồn trên web khi cần.'}
            </p>
            <button className="tf-prompt" disabled={busy} onClick={() => void ask(prompt)}>
              {prompt} <ArrowUpRight size={15} aria-hidden />
            </button>
          </div>
        )}
        {([...saved, ...turns] as Turn[]).map((t, i) => (
          <div key={t.id ?? 'live-' + (i - saved.length)}>
            <p className="tf-question">{t.question}</p>
            <p className="tf-answer">
              {citedAnswer(t.answer, t.links) ||
                (!t.notice ? (t.progress ?? 'Tôi đang đọc câu hỏi của bạn…') : '')}
            </p>
            {t.links
              ?.filter((link) => link.href.startsWith('/'))
              .map((link) => (
                <Link
                  key={link.href}
                  className="tf-prompt"
                  prefetch={false}
                  href={link.href}
                  onClick={close}
                >
                  {link.label} <ArrowUpRight size={15} aria-hidden />
                </Link>
              ))}
            {t.notice && <small>{t.notice}</small>}
            {t.tool && <ActionPanel tool={t.tool} question={t.question} close={close} />}
            {user?.role === 'ADMIN' && !!t.approvals?.length && (
              <ApprovalCard
                items={t.approvals}
                initialReason={t.approvalReason}
                close={close}
                adminId={user.id}
              />
            )}
            {role === 'ADMIN' && t.accounts && (
              <section className="tf-proposal">
                <strong>{t.accounts.total.toLocaleString('vi-VN')} tài khoản</strong>
                <small>Đăng ký gần nhất</small>
                {t.accounts.recent.map((account, index) => (
                  <p key={index}>
                    {account.name}
                    <small>
                      {
                        {
                          ADMIN: 'Quản trị',
                          ORGANIZER: 'Ban tổ chức',
                          STAFF: 'Nhân viên',
                          CUSTOMER: 'Khách hàng',
                        }[account.role]
                      }
                      {' · '}
                      {account.isActive ? 'Hoạt động' : 'Đã khóa'}
                    </small>
                  </p>
                ))}
              </section>
            )}
            {t.attachments?.map((item) => (
              <SavedEvent key={item.slug} item={item} close={close} />
            ))}
            {t.schedule?.map((item) => (
              <article className="tf-proposal" key={item.slug}>
                <ShowLink
                  show={{
                    slug: item.slug,
                    title: item.title,
                    date: item.startsAt,
                    cover: item.coverUrl,
                    city: item.venue.city,
                    venue: item.venue.name,
                  }}
                  close={close}
                />
              </article>
            ))}
            {t.cards?.map((show) => (
              <Proposal key={show.slug} show={show} close={close} />
            ))}
            {user && (t.chart || t.staff) && <Report id={user.id} role={user.role} />}
          </div>
        ))}
      </div>
      <footer hidden={browsing}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(field.current?.value ?? '');
          }}
        >
          <input
            ref={field}
            aria-label="Nhắn TickFlow AI"
            maxLength={600}
            placeholder="Hỏi TickFlow AI…"
            autoComplete="off"
          />
          {busy && latest?.answer ? (
            <button
              type="button"
              aria-label="Hiện ngay câu trả lời"
              title="Hiện ngay câu trả lời"
              onClick={() => {
                skip.current = true;
              }}
            >
              <FastForward size={17} />
            </button>
          ) : (
            <button aria-label="Gửi" disabled={busy || loading}>
              <ArrowUp size={20} />
            </button>
          )}
        </form>
        <small>
          {user
            ? 'Đã bật lịch sử theo vai trò. Không nhập mật khẩu hoặc mã vé.'
            : 'Chat tạm trong thẻ này. Đăng nhập để lưu lịch sử.'}
        </small>
      </footer>
    </div>
  );
}
