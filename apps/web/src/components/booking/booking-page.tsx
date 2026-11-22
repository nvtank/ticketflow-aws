'use client';

import { WaitingGate } from './waiting-gate';
import { BookingSteps } from './booking-steps';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { UserRole } from '@tixflow/shared';
import { AuthGate } from '@/components/auth/auth-gate';
import { apiGet, apiRequest } from '@/lib/api-client';
import { eventDetailSchema, dateTime, type EventDetail } from '@/lib/events';
import {
  bookingSchema,
  holdSchema,
  orderSchema,
  newerBookingSnapshot,
  type BookingData,
} from '@/lib/booking';
import { useBookingSelection } from '@/stores/booking-selection';
import { formatCurrency } from '@/lib/utils';
import { DEFAULT_ACCENT, resolveConcertAccent } from '@/lib/colors';
import { useStageStore } from '@/lib/lenis';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { QueryNotice } from '@/components/events/event-detail';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import { flyMiniTicketToNav } from '@/components/nav/Navbar';
import { SeatMap } from './seat-map';
import { HoldCountdown } from './hold-countdown';
import { useBookingRealtime } from './use-booking-realtime';

export function BookingPage({ slug }: { slug: string }) {
  return (
    <AuthGate roles={[UserRole.CUSTOMER]} embedded>
      <BookingEvent slug={slug} />
    </AuthGate>
  );
}

function BookingEvent({ slug }: { slug: string }) {
  const event = useQuery({
    queryKey: ['events', 'detail', slug],
    queryFn: () =>
      apiGet(`/events/${encodeURIComponent(slug)}`, eventDetailSchema, { anonymous: true }),
    retry: false,
    refetchInterval: 15000,
  });

  return (
    <div className="stage-container py-8">
      <BookingSteps current={1} />
      {event.data ? (
        event.data.waitingRoomEnabled ? (
          <WaitingGate key={event.data.id} eventId={event.data.id}>
            {(token) => <BookingFlow event={event.data!} admissionToken={token} />}
          </WaitingGate>
        ) : (
          <BookingFlow key={event.data.id} event={event.data} />
        )
      ) : (
        <QueryNotice
          pending={event.isPending}
          error={event.error}
          retry={() => void event.refetch()}
        />
      )}
    </div>
  );
}

function BookingFlow({ event, admissionToken }: { event: EventDetail; admissionToken?: string }) {
  const cache = useQueryClient();
  const router = useRouter();
  const connection = useBookingRealtime(event.id);
  const selection = useBookingSelection();
  const [confirmRelease, setConfirmRelease] = useState(false);
  const reserveBtnRef = useRef<HTMLButtonElement>(null);

  const clearSelection = useBookingSelection((state) => state.clear);
  useEffect(() => () => clearSelection(event.id), [event.id, clearSelection]);

  const concertAccent = useMemo(
    () =>
      resolveConcertAccent({
        coverUrl: event.coverUrl,
        slug: event.slug,
        title: event.title,
      }),
    [event.coverUrl, event.slug, event.title],
  );

  useEffect(() => {
    useStageStore.getState().setAccentColor(concertAccent);
    return () => useStageStore.getState().setAccentColor(DEFAULT_ACCENT);
  }, [concertAccent]);

  const requestKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const orderKey = useRef<{ holdId: string; key: string } | null>(null);

  const query = useQuery({
    queryKey: ['booking', event.id],
    queryFn: ({ signal }) => apiGet(`/events/${event.id}/booking-state`, bookingSchema, { signal }),
    refetchInterval: 10000,
    retry: false,
    structuralSharing: newerBookingSnapshot,
  });

  const invalidate = useCallback(async () => {
    await cache.invalidateQueries({ queryKey: ['booking', event.id] });
    await cache.invalidateQueries({ queryKey: ['orders'] });
  }, [cache, event.id]);

  const expire = useCallback(() => {
    toast.info('Thời gian giữ ghế đã hết. Hãy chọn lại ghế.');
    void invalidate();
  }, [invalidate]);

  useEffect(() => {
    if (query.data)
      useBookingSelection.getState().prune(
        event.id,
        query.data.seats.filter((s) => s.status === 'AVAILABLE').map((s) => s.id),
      );
  }, [event.id, query.data]);

  const checkout = useMutation({
    mutationFn: async (hold: NonNullable<BookingData['activeHold']>) => {
      if (hold.orderId) return { id: hold.orderId };
      if (orderKey.current?.holdId !== hold.id)
        orderKey.current = { holdId: hold.id, key: crypto.randomUUID() };
      return apiRequest('POST', '/orders', orderSchema, {
        holdId: hold.id,
        idempotencyKey: orderKey.current.key,
      });
    },
    onSuccess: (order) => router.push(`/checkout/${order.id}`),
    onError: (error) => {
      toast.error(error.message);
      void invalidate();
    },
  });

  const reserve = useMutation({
    mutationFn: (seatIds: string[]) => {
      const fingerprint = [...seatIds].sort().join(',');
      if (requestKey.current?.fingerprint !== fingerprint)
        requestKey.current = { fingerprint, key: crypto.randomUUID() };
      return apiRequest('POST', `/events/${event.id}/holds`, holdSchema, {
        seatIds,
        admissionToken,
        idempotencyKey: requestKey.current.key,
      });
    },
    onSuccess: (result) => {
      selection.clear(event.id);
      requestKey.current = null;
      flyMiniTicketToNav(reserveBtnRef.current);
      toast.success(
        result.state === 'ACTIVE'
          ? 'Đã giữ ghế. Đang chuyển sang thanh toán…'
          : 'Lượt giữ trước đã kết thúc.',
      );
      if (result.state === 'ACTIVE') checkout.mutate(result);
      void invalidate();
    },
    onError: (error) => {
      toast.error(error.message);
      void invalidate();
    },
  });

  const release = useMutation({
    mutationFn: () => apiRequest('DELETE', `/holds/${query.data?.activeHold?.id}`, holdSchema),
    onSuccess: async () => {
      setConfirmRelease(false);
      toast.success('Đã hủy giữ ghế.');
      await invalidate();
    },
    onError: (error) => {
      toast.error(error.message);
      void invalidate();
    },
  });

  if (!query.data)
    return (
      <QueryNotice
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    );

  const data = query.data;
  const hold = data.activeHold;
  const available = data.seats.filter((s) => s.status === 'AVAILABLE').map((s) => s.id);
  const selected =
    selection.eventId === event.id
      ? selection.seatIds.filter((id) => available.includes(id))
      : [];
  const chosen = data.seats.filter((s) => selected.includes(s.id));
  const held = data.seats.filter((s) => s.status === 'HELD_BY_ME');
  const activeSeats = hold ? held : chosen;
  const firstSeat = activeSeats[0];
  const firstSection = event.sections.find((s) => s.id === firstSeat?.sectionId);

  const saleOpen =
    Date.parse(data.serverTime) >= Date.parse(data.salesStartAt) &&
    Date.parse(data.serverTime) < Date.parse(data.salesEndAt);

  return (
    <div className="space-y-6">
      <Link href={`/events/${event.slug}`} className="text-link">
        ← Thông tin sự kiện
      </Link>
      <div>
        <p className="eyebrow">CHỌN CHỖ TRỰC TIẾP</p>
        <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">{event.title}</h1>
        <p className="mt-2 text-sm text-ink-soft">
          {dateTime(event.startsAt)} · {event.venue.name}
        </p>
        <p className="ds-mono mt-2 text-ink-soft" role="status">
          {connection === 'connected'
            ? '● ĐÃ KẾT NỐI THỜI GIAN THỰC'
            : '◌ ĐANG KẾT NỐI LẠI · TỰ ĐỒNG BỘ GHẾ ĐỊNH KỲ'}
        </p>
      </div>

      {query.isError && (
        <p role="alert" className="rounded-xl border border-warning bg-warning/10 p-4 text-sm">
          Chưa thể đồng bộ ghế mới nhất.{' '}
          <button className="underline" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        </p>
      )}
      {!saleOpen && (
        <p className="rounded-xl border border-warning bg-warning/10 p-4 text-sm text-warning">
          Sự kiện hiện chưa mở bán hoặc đã kết thúc bán vé.
        </p>
      )}

      <div className="grid min-w-0 items-start gap-7 lg:grid-cols-[minmax(0,1fr)_380px]">
        <SeatMap
          event={event}
          snapshot={data}
          selected={selected}
          locked={!!hold || reserve.isPending || checkout.isPending || !saleOpen}
          onToggle={(id) => {
            if (!selection.toggle(event.id, id, data.maxTicketsPerOrder))
              toast.error(`Tối đa ${data.maxTicketsPerOrder} vé mỗi lượt.`);
          }}
        />

        <div className="space-y-5 lg:sticky lg:top-24">
          <Card className="space-y-5">
            <h2 className="font-display text-2xl font-semibold">
              {hold ? 'Ghế bạn đang giữ' : 'Lựa chọn của bạn'}
            </h2>
            <p className="text-xs text-ink-soft">Tối đa {data.maxTicketsPerOrder} vé mỗi lượt.</p>
            {activeSeats.length ? (
              <ul className="space-y-3">
                {activeSeats.map((seat) => (
                  <li key={seat.id} className="flex justify-between gap-3 text-sm">
                    <span className="font-mono font-semibold">Ghế {seat.code}</span>
                    <strong className="font-mono">{formatCurrency(seat.priceVnd)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-soft">Chọn ghế còn trống trên sơ đồ.</p>
            )}
            <div className="flex justify-between border-t border-dashed border-ink/20 pt-4">
              <span className="ds-mono">Tổng tiền</span>
              <strong className="font-mono text-lg text-accent">
                {formatCurrency(activeSeats.reduce((sum, s) => sum + s.priceVnd, 0))}
              </strong>
            </div>

            {hold ? (
              <>
                <HoldCountdown
                  key={hold.expiresAt + data.serverTime}
                  expiresAt={hold.expiresAt}
                  serverTime={data.serverTime}
                  onExpired={expire}
                />
                <Button
                  variant="stub"
                  className="w-full"
                  loading={checkout.isPending}
                  disabled={checkout.isPending}
                  onClick={() => checkout.mutate(hold)}
                >
                  {checkout.isPending ? 'Đang tạo đơn…' : 'Tiếp tục đến đơn hàng'}
                </Button>
                {checkout.isError && (
                  <p role="alert" className="text-sm text-danger">
                    Chưa thể chuyển sang thanh toán: {checkout.error.message} Ghế vẫn được giữ trong
                    thời gian còn lại. Bấm tiếp tục để thử lại.
                  </p>
                )}
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={checkout.isPending}
                  onClick={() => setConfirmRelease(true)}
                >
                  Hủy giữ ghế
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs leading-6 text-ink-soft">
                  Xác nhận giữ ghế để chuyển sang thanh toán. Bạn có tối đa 5 phút để hoàn tất; tạo
                  đơn hàng không gia hạn thời gian này.
                </p>
                <Button
                  ref={reserveBtnRef}
                  variant="stub"
                  className="w-full"
                  loading={reserve.isPending || checkout.isPending}
                  disabled={!selected.length || reserve.isPending || checkout.isPending || !saleOpen}
                  onClick={() => reserve.mutate(selected)}
                >
                  {checkout.isPending
                    ? 'Đang chuyển sang thanh toán…'
                    : reserve.isPending
                      ? 'Đang xác nhận…'
                      : 'Xác nhận giữ ghế'}
                </Button>
              </>
            )}
          </Card>

          {/* Live synced mini Ticket Preview reflecting chosen seat */}
          {firstSeat && (
            <ConcertTicket
              concert={{
                id: event.id,
                slug: event.slug,
                title: event.title,
                artist: event.organization.name,
                category: event.category,
                startsAt: event.startsAt,
                venueName: event.venue.name,
                city: event.city,
                coverUrl: event.coverUrl,
                accentColor: concertAccent,
              }}
              seat={{
                section: firstSection?.name ?? 'KHU GHẾ',
                row: firstSeat.rowLabel,
                seatCode: firstSeat.code,
                priceVnd: firstSeat.priceVnd,
                tier: firstSection?.ticketType.name ?? 'STANDARD',
              }}
              statusLabel={hold ? 'ĐANG GIỮ' : 'ĐANG CHỌN'}
              interactive={false}
              tearable={false}
              compact
            />
          )}
        </div>
      </div>

      <Dialog open={confirmRelease} onOpenChange={setConfirmRelease}>
        <DialogContent>
          <DialogTitle className="font-display text-2xl font-semibold">
            Hủy lượt giữ ghế?
          </DialogTitle>
          <DialogDescription className="mt-3 text-sm text-ink-soft">
            Các ghế chưa bán sẽ được trả lại. Đơn đang chờ thanh toán cũng sẽ bị hủy.
          </DialogDescription>
          <Button className="mt-5" disabled={release.isPending} onClick={() => release.mutate()}>
            Xác nhận hủy giữ ghế
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
