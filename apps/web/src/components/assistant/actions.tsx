'use client';
import { useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import Link from 'next/link';
import { apiGet, apiRequest } from '@/lib/api-client';
import { useAuthState } from '@/stores/auth';
import { eventDetailSchema, managedEventListSchema, statusLabel } from '@/lib/events';
import { admissionSchema, staffEventsSchema } from '@/lib/reporting';
import { scannerConfigSchema } from '@/lib/operations';
import { holdSchema } from '@/lib/booking';
import { formatCurrency } from '@/lib/utils';

export const commands = {
  ORGANIZER: [
    'Tạo sự kiện',
    'Chỉnh giá vé',
    'Phân công nhân viên',
    'Gửi sự kiện xét duyệt',
    'Biểu đồ doanh thu',
  ],
  STAFF: ['Kiểm tra vé', 'Lịch phân công'],
  CUSTOMER: ['Tìm concert', 'Yêu cầu hoàn tiền'],
  ADMIN: ['Sự kiện chờ duyệt', 'Tổ chức chờ duyệt', 'Biểu đồ doanh thu', 'Danh sách người dùng'],
};
export type Action =
  'createEvent' | 'changePrice' | 'assignStaff' | 'submitEvent' | 'verifyTicket' | 'refundOrder';
type Result = { message: string; href?: string };
type Decision = { summary: string; label: string; execute: () => Promise<Result> };

function Review({
  decision,
  back,
  close,
}: {
  decision: Decision;
  back: () => void;
  close: () => void;
}) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function confirm() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const outcome = await decision.execute();
      setResult(outcome);
      for (const key of [
        'organizer',
        'staff',
        'operations',
        'tickets',
        'booking',
        'assistant-report',
        'assistant-orders',
      ])
        void cache.invalidateQueries({ queryKey: [key] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hãy kiểm tra trạng thái trước khi thử lại.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="tf-action" role="status">
      <p>{result?.message ?? decision.summary}</p>
      {result?.href && (
        <Link onClick={close} href={result.href}>
          Xem chi tiết ↗
        </Link>
      )}
      {error && <p role="alert">{error}</p>}
      {!result && (
        <div className="tf-total">
          <button disabled={busy} onClick={back}>
            {error ? 'Quay lại' : 'Hủy'}
          </button>
          {!error && (
            <button disabled={busy} onClick={() => void confirm()}>
              {busy ? 'Đang xử lý…' : decision.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function HoldSeats({
  eventId,
  slug,
  codes,
  ids,
  total,
  close,
}: {
  eventId: string;
  slug: string;
  codes: string[];
  ids: string[];
  total: number;
  close: () => void;
}) {
  const [decision, set] = useState<Decision>();
  const [expired, expire] = useState(false);
  const key = useRef('');
  if (decision) return <Review close={close} back={() => set(undefined)} decision={decision} />;
  return (
    <button
      className="tf-prompt"
      disabled={expired}
      onClick={() => {
        key.current ||= crypto.randomUUID();
        const idempotencyKey = key.current;
        set({
          summary:
            'Giữ ghế ' +
            codes.join(', ') +
            ' · ' +
            formatCurrency(total) +
            '? Bạn chưa bị trừ tiền.',
          label: 'Xác nhận giữ ghế',
          execute: async () => {
            const hold = await apiRequest('POST', '/events/' + eventId + '/holds', holdSchema, {
              seatIds: ids,
              idempotencyKey,
            });
            if (hold.state !== 'ACTIVE') {
              expire(true);
              throw Error('Phiên giữ ghế đã kết thúc. Vui lòng tìm lại ghế.');
            }
            return {
              message:
                'Đang giữ ' +
                codes.join(', ') +
                ' đến ' +
                new Date(hold.expiresAt).toLocaleTimeString('vi-VN') +
                '. Mở đặt vé để thanh toán.',
              href: '/events/' + slug + '/booking',
            };
          },
        });
      }}
    >
      Giữ ghế trong chat
    </button>
  );
}

type Prepare = { review: (decision: Decision) => void };
function StaffCheck({ review }: Prepare) {
  const userId = useAuthState((s) => s.user?.id);
  const [eventId, select] = useState('');
  const [gateId, gate] = useState('');
  const [message, show] = useState('');
  const [busy, wait] = useState(false);
  const events = useQuery({
    queryKey: ['assistant-staff', userId],
    queryFn: () => apiGet('/check-in/events', staffEventsSchema),
    gcTime: 0,
  });
  const config = useQuery({
    queryKey: ['assistant-gate', userId, eventId],
    queryFn: () => apiGet('/check-in/events/' + eventId + '/config', scannerConfigSchema),
    enabled: !!eventId,
    gcTime: 0,
  });
  const gates = config.data?.gates ?? [];
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !eventId || !config.data) return;
        const body = {
          eventId,
          credential: String(new FormData(e.currentTarget).get('credential')).trim(),
          ...(gateId ? { gateId } : {}),
        };
        wait(true);
        show('');
        try {
          const check = await apiRequest('POST', '/check-in/verify', admissionSchema, body);
          if (check.outcome !== 'VALID' || !check.ticket) {
            show(check.message);
            return;
          }
          review({
            summary: [
              events.data?.items.find((v) => v.id === eventId)?.title,
              gates.find((g) => g.id === gateId)?.name,
              check.ticket.section,
              check.ticket.seatCode,
              'Vé hợp lệ. Xác nhận sẽ đánh dấu vé đã sử dụng.',
            ]
              .filter(Boolean)
              .join(' · '),
            label: 'Xác nhận vào cổng',
            execute: async () => {
              const result = await apiRequest('POST', '/check-in/confirm', admissionSchema, body);
              return { message: result.message };
            },
          });
        } catch (err) {
          show(err instanceof Error ? err.message : 'Không thể kiểm tra vé.');
        } finally {
          wait(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        <label>
          Sự kiện
          <select
            required
            value={eventId}
            onChange={(e) => {
              select(e.target.value);
              gate('');
              show('');
            }}
          >
            <option value="">Chọn sự kiện</option>
            {events.data?.items.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
          </select>
        </label>
        {events.data && !events.data.items.length && <small>Chưa có sự kiện được phân công.</small>}
        {(events.isError || config.isError) && <small>Không thể tải dữ liệu soát vé.</small>}
        {gates.length > 0 && (
          <label>
            Cổng
            <select required value={gateId} onChange={(e) => gate(e.target.value)}>
              <option value="">Chọn cổng</option>
              {gates.map((g) => (
                <option disabled={!g.enabled} key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {config.data && (
          <>
            <label>
              {config.data.manualCodeAllowed ? 'Mã vé hoặc QR' : 'Nội dung QR'}
              <input
                name="credential"
                required
                maxLength={256}
                autoComplete="off"
                type="password"
              />
            </label>
            <button>Kiểm tra vé</button>
            <Link href={'/staff/events/' + eventId + '/scan'}>Mở camera ↗</Link>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </fieldset>
    </form>
  );
}

const ordersSchema = z.array(
  z.object({
    id: z.uuid(),
    totalVnd: z.number(),
    event: z.object({ title: z.string() }),
    items: z.array(z.object({ seat: z.object({ code: z.string() }) })),
  }),
);
function Refund({ review }: Prepare) {
  const userId = useAuthState((s) => s.user?.id);
  const orders = useQuery({
    queryKey: ['assistant-orders', userId],
    queryFn: () => apiGet('/assistant/refund-orders', ordersSchema),
    gcTime: 0,
  });
  if (!orders.data)
    return <small>{orders.isError ? 'Không tải được đơn hàng.' : 'Đang kiểm tra đơn hàng…'}</small>;
  if (!orders.data.length)
    return (
      <small>
        Không có đơn phù hợp để gửi yêu cầu. <Link href="/refunds">Xem lịch sử hoàn tiền ↗</Link>
      </small>
    );
  const describe = (o: z.infer<typeof ordersSchema>[number]) =>
    o.event.title +
    ' · ' +
    o.items.map((i) => i.seat.code).join(', ') +
    ' · ' +
    formatCurrency(o.totalVnd);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const order = orders.data.find((o) => o.id === form.get('order'));
        const reason = String(form.get('reason')).trim();
        if (!order) return;
        review({
          summary:
            describe(order) +
            '\nLý do: ' +
            reason +
            '\nYêu cầu áp dụng cho toàn bộ đơn. Vé tạm ngừng check-in trong khi chờ xét duyệt.',
          label: 'Gửi yêu cầu',
          execute: async () => {
            await apiRequest(
              'POST',
              '/operations/orders/' + order.id + '/refund',
              z.object({ id: z.uuid(), status: z.string() }),
              { reason },
            );
            return {
              message: 'Đã gửi yêu cầu hoàn tiền. Bạn có thể theo dõi kết quả trong mục Hoàn tiền.',
              href: '/refunds',
            };
          },
        });
      }}
    >
      <label>
        Đơn hàng
        <select name="order" required>
          <option value="">Chọn đơn hàng</option>
          {orders.data.map((o) => (
            <option key={o.id} value={o.id}>
              {describe(o)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Lý do (ít nhất 10 ký tự)
        <textarea name="reason" minLength={10} required maxLength={1000} />
      </label>
      <button>Kiểm tra yêu cầu</button>
    </form>
  );
}

function CreateDraft({ review, question }: Prepare & { question: string }) {
  const userId = useAuthState((s) => s.user?.id);
  const title = question
    .match(/(?:sự kiện|concert|đêm diễn|show|event)\s+(?:tên là |tên |mới )?(.+)$/iu)?.[1]
    ?.replace(/^["“]|["”]$/g, '');
  const orgs = useQuery({
    queryKey: ['assistant-orgs', userId],
    queryFn: () =>
      apiGet(
        '/organizations/me',
        z.array(z.object({ id: z.uuid(), name: z.string(), status: z.string() })),
      ),
    gcTime: 0,
  });
  const approved = orgs.data?.filter((o) => o.status === 'APPROVED');
  if (!approved?.length)
    return (
      <small>{orgs.isPending ? 'Đang tải…' : 'Cần tổ chức đã được duyệt để tạo concert.'}</small>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const field = (name: string) => String(form.get(name)).trim();
        const time = (name: string) => new Date(field(name) + '+07:00').toISOString();
        const payload = {
          organizationId: field('org'),
          category: 'MUSIC',
          title: field('title'),
          description: field('description'),
          ticketPolicy: field('policy'),
          venue: { name: field('venue'), city: field('city'), address: field('address') },
          startsAt: time('start'),
          endsAt: time('end'),
          salesStartAt: time('open'),
          salesEndAt: time('stop'),
          galleryUrls: [],
          maxTicketsPerOrder: 4,
        };
        review({
          label: 'Tạo bản nháp',
          summary: [
            payload.title,
            approved.find((o) => o.id === payload.organizationId)?.name,
            payload.venue.name + ', ' + payload.venue.address + ', ' + payload.venue.city,
            'Diễn từ ' +
              field('start').replace('T', ' ') +
              ' đến ' +
              field('end').replace('T', ' '),
            'Bán vé từ ' +
              field('open').replace('T', ' ') +
              ' đến ' +
              field('stop').replace('T', ' '),
            'Nhạc · tối đa 4 vé/đơn',
            payload.description,
            payload.ticketPolicy,
          ].join('\n'),
          execute: async () => {
            const data = await apiRequest('POST', '/organizer/events', eventDetailSchema, payload);
            return {
              message: 'Đã tạo bản nháp. Thêm sơ đồ ghế trước khi gửi duyệt.',
              href: '/organizer/events/' + data.id,
            };
          },
        });
      }}
    >
      <label>
        Tổ chức
        <select name="org" required>
          {approved.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tên concert
        <input name="title" defaultValue={title} required minLength={3} maxLength={180} />
      </label>
      <label>
        Mô tả (từ 20 ký tự)
        <textarea name="description" required minLength={20} />
      </label>
      <label>
        Địa điểm
        <input name="venue" required minLength={2} />
      </label>
      <label>
        Thành phố
        <input name="city" required minLength={2} />
      </label>
      <label>
        Địa chỉ
        <input name="address" required minLength={3} />
      </label>
      {Object.entries({ start: 'Bắt đầu', end: 'Kết thúc', open: 'Mở bán', stop: 'Ngừng bán' }).map(
        ([name, label]) => (
          <label key={name}>
            {label}
            <input type="datetime-local" required name={name} />
          </label>
        ),
      )}
      <label>
        Chính sách vé (từ 10 ký tự)
        <textarea name="policy" required minLength={10} />
      </label>
      <button>Xem lại bản nháp</button>
    </form>
  );
}

function Manage({ tool, review, question }: Prepare & { tool: Action; question: string }) {
  const [page, setPage] = useState(1);
  const [selected, select] = useState<string>();
  const userId = useAuthState((s) => s.user?.id);
  const query = useQuery({
    queryKey: ['organizer', 'chat-events', userId, page],
    queryFn: () => apiGet('/organizer/events?pageSize=20&page=' + page, managedEventListSchema),
    gcTime: 0,
  });
  if (!query.data)
    return <small>{query.isError ? 'Chưa tải được sự kiện.' : 'Đang tải sự kiện…'}</small>;
  const { items, pagination } = query.data;
  const events = items.filter(
    (e) => tool === 'assignStaff' || ['DRAFT', 'REJECTED'].includes(e.status),
  );
  const lower = question.toLowerCase();
  const named = events.filter(
    (e) => lower.includes(e.title.toLowerCase()) || lower.includes(e.slug.toLowerCase()),
  );
  const id = selected ?? (named.length === 1 ? named[0]!.id : '');
  const event = events.find((e) => e.id === id);
  const types = [...new Map(event?.sections.map((s) => [s.ticketType.id, s.ticketType])).values()];
  const href = '/organizer/events/' + id;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!event) return;
        const form = new FormData(e.currentTarget);
        const base = event.title + ' · ' + event.organization.name;
        if (tool === 'submitEvent')
          review({
            label: 'Xác nhận gửi',
            summary: base + '\nHồ sơ sẽ tạm khóa chỉnh sửa khi đang chờ duyệt.',
            execute: async () => {
              await apiRequest('POST', href + '/submit', eventDetailSchema);
              return { message: 'Đã gửi sự kiện cho quản trị viên xét duyệt.', href };
            },
          });
        if (tool === 'assignStaff') {
          const email = String(form.get('email')).trim();
          review({
            label: 'Phân công',
            summary: base + '\nCấp quyền soát vé cho ' + email + '?',
            execute: async () => {
              await apiRequest('POST', href + '/staff', z.object({ id: z.string() }), { email });
              return { message: 'Đã phân công nhân viên.', href };
            },
          });
        }
        if (tool === 'changePrice') {
          const type = types.find((t) => t.id === form.get('type'));
          if (!type) return;
          const priceVnd = Number(form.get('price'));
          review({
            label: 'Cập nhật giá',
            summary:
              base +
              '\n' +
              type.name +
              ' · ' +
              formatCurrency(type.priceVnd) +
              ' → ' +
              formatCurrency(priceVnd) +
              '\nÁp dụng cho các khu ' +
              event.sections
                .filter((s) => s.ticketType.id === type.id)
                .map((s) => s.name)
                .join(', '),
            execute: async () => {
              await apiRequest(
                'PATCH',
                href + '/ticket-types/' + type.id + '/price',
                z.object({ priceVnd: z.number() }),
                { priceVnd, previousPriceVnd: type.priceVnd },
              );
              return {
                message:
                  'Đã cập nhật giá ' + type.name + ' thành ' + formatCurrency(priceVnd) + '.',
                href,
              };
            },
          });
        }
      }}
    >
      <label>
        Sự kiện
        <select required value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Chọn sự kiện</option>
          {events.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title} · {statusLabel[v.status]}
            </option>
          ))}
        </select>
      </label>
      {!events.length && <small>Không có sự kiện phù hợp trên trang này.</small>}
      {pagination.totalPages > 1 && (
        <div className="tf-total">
          {[-1, 1].map((n) => (
            <button
              type="button"
              key={n}
              disabled={page + n < 1 || page + n > pagination.totalPages}
              onClick={() => {
                select('');
                setPage(page + n);
              }}
            >
              {n < 0 ? 'Trang trước' : 'Trang sau'}
            </button>
          ))}
        </div>
      )}
      {event && (
        <fieldset key={event.id}>
          {tool === 'assignStaff' && (
            <label>
              Email nhân viên
              <input
                type="email"
                name="email"
                defaultValue={question.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0]}
                required
                maxLength={254}
              />
            </label>
          )}
          {tool === 'changePrice' && !!types.length && (
            <>
              <label>
                Hạng vé
                <select
                  name="type"
                  required
                  defaultValue={types.find((t) => lower.includes(t.name.toLowerCase()))?.id}
                >
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {formatCurrency(t.priceVnd)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Giá mới (đồng)
                <input
                  type="number"
                  min={0}
                  max={100000000}
                  defaultValue={question
                    .match(
                      /(?:thành|lên|xuống|còn|giá|bằng)\s+(\d{1,3}(?:[.,]\d{3})+|\d{4,9})(?![\dk])/iu,
                    )?.[1]
                    ?.replace(/[.,]/g, '')}
                  name="price"
                  required
                />
              </label>
            </>
          )}
          {tool !== 'assignStaff' && !types.length ? (
            <Link href={href}>Thêm sơ đồ ghế trước ↗</Link>
          ) : (
            <button>Xem lại thao tác</button>
          )}
        </fieldset>
      )}
    </form>
  );
}

export function ActionPanel({
  tool,
  question,
  close,
}: {
  tool: Action;
  question: string;
  close: () => void;
}) {
  const role = useAuthState((s) => s.user?.role);
  const [decision, review] = useState<Decision>();
  const [cancelled, cancel] = useState(false);
  if (cancelled) return <small>Đã hủy thao tác.</small>;
  let panel: ReactNode;
  if (role === 'STAFF' && tool === 'verifyTicket') panel = <StaffCheck review={review} />;
  else if (role === 'CUSTOMER' && tool === 'refundOrder') panel = <Refund review={review} />;
  else if (role === 'ORGANIZER' && tool === 'createEvent')
    panel = <CreateDraft question={question} review={review} />;
  else if (role === 'ORGANIZER' && ['submitEvent', 'assignStaff', 'changePrice'].includes(tool))
    panel = <Manage tool={tool} question={question} review={review} />;
  else return null;
  return (
    <article className="tf-proposal tf-action">
      {decision ? <Review decision={decision} close={close} back={() => cancel(true)} /> : panel}
    </article>
  );
}
