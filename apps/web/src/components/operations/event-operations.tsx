'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { apiGet } from '@/lib/api-client';
import { settingsSchema } from '@/lib/operations';
import { paginationSchema } from '@/lib/reporting';
import { dateTime, statusLabel } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryNotice } from '@/components/events/event-detail';
import { AdmissionSettings, GateManager } from './admission-settings';
import { GuestList } from './guest-list';
import { AttendanceReport } from './attendance-report';
import { EventActions } from './event-actions';
import { Refunds } from './refunds';
import { Pagination } from './operations-ui';
import { useLiveOperations } from './use-live-operations';
export function EventOperations({ id, admin = false }: { id: string; admin?: boolean }) {
  const live = useLiveOperations(id);
  const query = useQuery({
    queryKey: ['operations', 'settings', id],
    queryFn: () => apiGet(`/operations/events/${id}/settings`, settingsSchema),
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
  return (
    <div className="space-y-7">
      <Link
        className="text-sm text-primary"
        href={admin ? '/admin/operations' : `/organizer/events/${id}`}
      >
        ← {admin ? 'Các sự kiện' : 'Quản lý sự kiện'}
      </Link>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="eyebrow">Vận hành sự kiện</p>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${
              live
                ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                : 'border-muted-foreground/30 text-muted-foreground'
            }`}
          >
            <span
              className={`size-1.5 rounded-full ${live ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground/50'}`}
            />
            {live ? 'Trực tiếp' : 'Đang kết nối lại...'}
          </span>
        </div>
        <h1 className="mt-3 text-3xl font-bold">{data.title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Cổng, khách tham dự, thông báo, hoàn tiền và báo cáo. Số liệu vào cổng cập nhật tức thì
          khi còn kết nối trực tiếp.
        </p>
      </div>
      <Button asChild>
        <Link href={`/${admin ? 'admin' : 'organizer'}/events/${id}/scan`}>
          Mở camera quét vé sự kiện
        </Link>
      </Button>
      <nav className="flex flex-wrap gap-3 text-sm text-primary" aria-label="Các phần vận hành">
        <a href="#admission">Cấu hình cổng</a>
        <a href="#guests">Danh sách khách</a>
        <a href="#report">Báo cáo</a>
        <a href="#refunds">Hoàn tiền</a>
      </nav>
      <section id="admission" className="scroll-mt-8 space-y-7">
        <AdmissionSettings
          key={`${id}:${data.opensAt}:${data.closesAt}:${data.dynamicQrEnabled}:${data.manualCodeAllowed}`}
          data={data}
        />
        <GateManager data={data} />
      </section>
      <section id="guests" className="scroll-mt-8">
        <GuestList eventId={id} manage gates={data.gates} />
      </section>
      <section id="report" className="scroll-mt-8">
        <AttendanceReport eventId={id} />
      </section>
      <EventActions eventId={id} status={data.status} />
      <section id="refunds" className="scroll-mt-8">
        <Refunds eventId={id} manage admin={admin} />
      </section>
    </div>
  );
}
const eventsSchema = z.object({
  items: z.array(
    z.object({ id: z.uuid(), title: z.string(), status: z.string(), startsAt: z.string() }),
  ),
  pagination: paginationSchema,
});
export function OperationsHome({ admin = false }: { admin?: boolean }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['operations', 'events', page],
    queryFn: () => apiGet(`/operations/events?page=${page}&pageSize=20`, eventsSchema),
  });
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Vận hành sự kiện</h1>
      <p className="text-sm text-muted-foreground">
        Chọn sự kiện để quản lý cổng, hỗ trợ khách, xem lịch sử và báo cáo.
      </p>
      {query.data ? (
        <>
          {!query.data.items.length && <Card>Chưa có sự kiện.</Card>}
          <div className="grid gap-4 sm:grid-cols-2">
            {query.data.items.map((e) => (
              <Card key={e.id} className="space-y-3">
                <h2 className="text-lg font-semibold">{e.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {dateTime(e.startsAt)} ·{' '}
                  {statusLabel[e.status as keyof typeof statusLabel] ?? e.status}
                </p>
                <Link
                  className="inline-block text-sm text-primary"
                  href={`/${admin ? 'admin' : 'organizer'}/events/${e.id}/operations`}
                >
                  Mở trang vận hành →
                </Link>
              </Card>
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={query.data.pagination.totalPages}
            onChange={setPage}
          />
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
