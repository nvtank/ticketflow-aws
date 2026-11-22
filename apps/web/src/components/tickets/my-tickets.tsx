'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { z } from 'zod';
import { UserRole } from '@tixflow/shared';
import {
  ArrowUpRight,
  Box,
  Layers,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { AccountNavigation } from '@/components/layout/account-navigation';
import { BookingSteps } from '@/components/booking/booking-steps';
import { AuthGate } from '@/components/auth/auth-gate';
import { apiGet, eventListSchema } from '@/lib/api-client';
import { ticketSchema, ticketStatusLabel } from '@/lib/payments';
import { formatCurrency, cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryNotice } from '@/components/events/event-detail';
import { TicketActions } from '@/components/operations/ticket-actions';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import { Ticket3DView } from '@/three/Ticket3D/Ticket3DView';
import {
  TICKET_TEMPLATE_LIST,
  type TicketTemplateId,
} from '@/components/ticket/ticketTemplates';

const listSchema = z.object({
  items: z.array(ticketSchema),
  pagination: eventListSchema.shape.pagination,
});

function TicketQr({ ticket: t }: { ticket: z.infer<typeof ticketSchema> }) {
  const [remaining, setRemaining] = useState(
    t.qrExpiresAt && t.serverTime
      ? Math.max(0, Math.ceil((Date.parse(t.qrExpiresAt) - Date.parse(t.serverTime)) / 1000))
      : null,
  );

  useEffect(() => {
    if (!t.qrExpiresAt || !t.serverTime) return;
    const duration = Date.parse(t.qrExpiresAt) - Date.parse(t.serverTime);
    const started = performance.now();
    const timer = setInterval(
      () => setRemaining(Math.max(0, Math.ceil((duration - (performance.now() - started)) / 1000))),
      250,
    );
    return () => clearInterval(timer);
  }, [t.qrExpiresAt, t.serverTime]);

  return (
    <div className="rounded-xl border border-dashed border-ink/25 bg-paper p-6 text-center">
      {remaining === 0 ? (
        <p role="status" className="py-10 text-sm text-warning">
          Đang lấy QR mới. Nếu mất mạng, kết nối lại để mở vé.
        </p>
      ) : (
        <QRCodeSVG
          className="mx-auto h-auto max-w-full rounded-lg border border-ink/15 bg-white p-3"
          value={t.qrCredential!}
          size={216}
          level="M"
          role="img"
          aria-label={`Mã QR vé ${t.code}`}
        />
      )}
      <p className="mt-3 font-mono text-xs text-ink-soft">
        {t.dynamicQr
          ? `QR TỰ THAY ĐỔI · MÃ HIỆN TẠI CÒN ${remaining ?? 0} GIÂY · MỞ TRỰC TIẾP KHI VÀO CỔNG.`
          : 'XUẤT TRÌNH MÃ QR NÀY KHI VÀO CỔNG CHECK-IN.'}
      </p>
    </div>
  );
}

function TicketCardView({
  ticket: t,
  detail = false,
}: {
  ticket: z.infer<typeof ticketSchema>;
  detail?: boolean;
}) {
  const [view3D, setView3D] = useState(false);
  const [variant, setVariant] = useState<TicketTemplateId>('classic-offset');

  const concertData = {
    id: t.eventId,
    slug: t.event.slug,
    title: t.event.title,
    startsAt: t.event.startsAt,
    venueName: t.event.venueName,
    address: t.event.address,
  };

  const seatData = {
    section: t.section,
    seatCode: t.seatCode,
    priceVnd: t.priceVnd,
  };

  return (
    <div className="space-y-4">
      {detail && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {TICKET_TEMPLATE_LIST.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setVariant(tpl.id)}
                className={cn(
                  'rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors',
                  variant === tpl.id
                    ? 'border-ink bg-highlight text-ink'
                    : 'border-ink/20 bg-paper-2 text-ink hover:border-ink/50',
                )}
              >
                {tpl.name}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-ink/20 bg-paper-2 p-1">
            <button
              type="button"
              onClick={() => setView3D(false)}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-[10px] font-bold uppercase',
                !view3D ? 'bg-ink text-paper' : 'text-ink-soft',
              )}
            >
              <Layers className="size-3" /> Vé 2D
            </button>
            <button
              type="button"
              onClick={() => setView3D(true)}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-[10px] font-bold uppercase',
                view3D ? 'bg-ink text-paper' : 'text-ink-soft',
              )}
            >
              <Box className="size-3" /> Vé 3D
            </button>
          </div>
        </div>
      )}

      {detail && view3D ? (
        <div className="rounded-2xl border border-dashed border-ink/25 bg-paper-2 p-4">
          <Ticket3DView concert={concertData} seat={seatData} variant={variant} />
        </div>
      ) : (
        <ConcertTicket
          concert={concertData}
          seat={seatData}
          ticketId={t.id}
          orderCode={t.code}
          qrValue={t.qrCredential ?? t.code}
          statusLabel={ticketStatusLabel[t.status]}
          variant={variant}
          interactive={detail}
          tearable={detail}
          showActions={detail}
          compact={!detail}
        />
      )}

      {detail ? (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-ink/15 pb-3">
            <p className="text-sm font-medium">
              {t.event.address} · <strong className="font-mono">{formatCurrency(t.priceVnd)}</strong>
            </p>
            <span className="ds-mono text-ink-soft">{t.code}</span>
          </div>

          {t.qrCredential ? (
            <TicketQr key={`${t.qrCredential}:${t.serverTime}`} ticket={t} />
          ) : (
            <p className="text-sm text-ink-soft">
              {t.status === 'USED'
                ? 'Vé này đã được sử dụng.'
                : t.status === 'CANCELLED'
                  ? 'Vé đã bị hủy.'
                  : 'Vé đang tạm ngừng hiển thị QR hoặc chưa có mã xác minh. Kiểm tra yêu cầu hoàn tiền, thông báo sự kiện hoặc liên hệ ban tổ chức.'}
            </p>
          )}

          {t.eventStatus === 'POSTPONED' && (
            <p className="text-sm text-warning">
              Sự kiện đang tạm hoãn. Theo dõi thông báo để biết lịch mới.
            </p>
          )}

          <p className="flex items-center gap-2 text-xs leading-6 text-ink-soft">
            <ShieldCheck className="size-4 shrink-0 text-success" />
            Giữ mã QR riêng tư. Mỗi vé chỉ check-in một lần.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {t.isOriginalBuyer && (
              <Button asChild variant="outline">
                <Link href={`/checkout/${t.orderId}`}>Xem đơn hàng</Link>
              </Button>
            )}
            <Link
              href={`/events/${t.event.slug}#reviews`}
              className="text-link inline-flex items-center gap-1.5"
            >
              <MessageCircle className="size-3.5" />
              Xem sự kiện & chia sẻ trải nghiệm
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <TicketActions
            id={t.id}
            active={t.status === 'VALID' && !!t.qrCredential && t.eventStatus === 'PUBLISHED'}
          />
        </Card>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <Button asChild variant="default" size="sm">
            <Link href={`/my-tickets/${t.id}`}>Mở vé & mã QR</Link>
          </Button>
          <Link
            href={`/events/${t.event.slug}#reviews`}
            className="text-link inline-flex items-center gap-1"
          >
            Sự kiện <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}

export function MyTickets({ id }: { id?: string }) {
  return (
    <AuthGate roles={[UserRole.CUSTOMER]} embedded>
      {id ? <TicketDetail id={id} /> : <TicketsList />}
    </AuthGate>
  );
}

function TicketDetail({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['tickets', id],
    queryFn: () => apiGet(`/tickets/${id}`, ticketSchema),
    refetchInterval: 10000,
    retry: false,
  });

  return (
    <div className="stage-container max-w-4xl space-y-6 py-10">
      <AccountNavigation />
      <BookingSteps current={3} />
      <Link className="text-link" href="/my-tickets">
        ← Vé của tôi
      </Link>
      <h1 className="font-display text-3xl font-bold sm:text-4xl">Chi tiết tấm vé</h1>
      {query.data ? (
        <TicketCardView ticket={query.data} detail />
      ) : (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
    </div>
  );
}

function TicketsList() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['tickets', 'me', page],
    queryFn: () => apiGet(`/tickets/me?page=${page}&pageSize=6`, listSchema),
    retry: false,
  });

  return (
    <div className="stage-container space-y-7 py-10">
      <AccountNavigation />
      <div>
        <p className="eyebrow">BỘ SƯU TẬP VÉ DAYLIGHT STAGE</p>
        <h1 className="mt-3 font-display text-4xl font-bold">Vé của tôi</h1>
        <p className="mt-2 text-ink-soft">
          Mỗi đêm diễn là một tấm vé lưu niệm. Mở vé để xoay 3D, tải ảnh PNG và xuất trình QR tại
          cổng.
        </p>
      </div>
      {query.data ? (
        <>
          <div className="grid items-start gap-8 lg:grid-cols-2">
            {query.data.items.length ? (
              query.data.items.map((t) => <TicketCardView key={t.id} ticket={t} />)
            ) : (
              <Card className="lg:col-span-2">
                <p className="mb-5 text-ink-soft">Bạn chưa có vé. Khám phá concert để bắt đầu.</p>
                <Button asChild variant="stub">
                  <Link href="/events">Khám phá concert</Link>
                </Button>
              </Card>
            )}
          </div>
          {query.data.pagination.totalPages > 1 && (
            <div className="flex justify-center gap-3">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Trang trước
              </Button>
              <Button
                variant="outline"
                disabled={page >= query.data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Trang sau
              </Button>
            </div>
          )}
        </>
      ) : (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
    </div>
  );
}
