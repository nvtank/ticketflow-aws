'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TrendChart } from '@/components/analytics/trend-chart';
import { apiGet } from '@/lib/api-client';
import { attendanceSchema, staffEventsSchema } from '@/lib/reporting';
import { dateTime } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryNotice } from '@/components/events/event-detail';
import { CountChart } from '@/components/analytics/count-chart';
import { MetricGrid } from '@/components/analytics/report-widgets';
export function StaffEvents() {
  const [selectedId, setSelectedId] = useState('');
  const q = useQuery({
    queryKey: ['staff', 'events'],
    queryFn: () => apiGet('/check-in/events', staffEventsSchema),
    refetchInterval: 5000,
  });
  const event = q.data?.items.find((item) => item.id === selectedId) ?? q.data?.items[0];
  const stats = useQuery({
    queryKey: ['staff', 'overview-stats', event?.id],
    queryFn: ({ signal }) =>
      apiGet('/check-in/events/' + event!.id + '/stats', attendanceSchema, { signal }),
    enabled: Boolean(event),
    refetchInterval: 5000,
  });
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Không gian soát vé</h1>
      <p className="text-muted-foreground">
        Chỉ các sự kiện bạn được phân công. Quét QR hoặc nhập mã vé để xác minh tại cổng.
      </p>
      {q.data ? (
        <>
          <MetricGrid
            items={[
              { label: 'Sự kiện được phân công', value: q.data.items.length },
              { label: 'Vé hợp lệ', value: q.data.items.reduce((n, e) => n + e.totalTickets, 0) },
              { label: 'Đã check-in', value: q.data.items.reduce((n, e) => n + e.checkedIn, 0) },
            ]}
          />
          {event && (
            <section className="space-y-4" aria-label="Tiến độ check-in">
              <label className="grid max-w-lg gap-2 text-sm font-semibold">
                Xem số liệu theo sự kiện
                <select
                  className="w-full rounded-xl border border-ink/20 bg-paper p-3"
                  value={event.id}
                  onChange={(e) => setSelectedId(e.target.value)}
                >
                  {q.data.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              {stats.data ? (
                <div className="grid gap-4 xl:grid-cols-2">
                  <TrendChart attendance={stats.data} />
                  <CountChart
                    initialView="pie"
                    title="Trạng thái vé"
                    data={[
                      { key: 'Đã check-in', count: stats.data.checkedIn },
                      { key: 'Chưa check-in', count: stats.data.remaining },
                      { key: 'Đã hủy', count: stats.data.cancelled },
                    ]}
                  />
                </div>
              ) : (
                <QueryNotice
                  pending={stats.isPending}
                  error={stats.error}
                  retry={() => void stats.refetch()}
                />
              )}
            </section>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            {q.data.items.length ? (
              q.data.items.map((e) => (
                <Card key={e.id}>
                  <h2 className="text-xl font-semibold">{e.title}</h2>
                  <p className="my-3 text-sm text-muted-foreground">
                    {dateTime(e.startsAt)} · {e.venueName}
                  </p>
                  <p className="mb-5 text-sm">
                    Đã vào: {e.checkedIn}/{e.totalTickets}
                  </p>
                  {e.status === 'PUBLISHED' ? (
                    <Button asChild>
                      <Link href={`/staff/events/${e.id}/scan`}>Mở cổng check-in</Link>
                    </Button>
                  ) : (
                    <p className="text-sm">Sự kiện chưa mở hoặc đã đóng check-in.</p>
                  )}
                </Card>
              ))
            ) : (
              <Card>Chưa có sự kiện được phân công.</Card>
            )}
          </div>
        </>
      ) : (
        <QueryNotice pending={q.isPending} error={q.error} retry={() => void q.refetch()} />
      )}
    </div>
  );
}
