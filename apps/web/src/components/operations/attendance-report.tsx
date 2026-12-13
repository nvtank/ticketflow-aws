'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet } from '@/lib/api-client';
import { downloadCsv, reportSchema, vietnamIso } from '@/lib/operations';
import { formatCurrency } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { QueryNotice } from '@/components/events/event-detail';
import { MetricGrid, AttendanceChart } from '@/components/analytics/report-widgets';
export function AttendanceReport({ eventId }: { eventId: string }) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [filter, setFilter] = useState('');
  const query = useQuery({
    queryKey: ['operations', 'report', eventId, filter],
    queryFn: () => apiGet(`/operations/events/${eventId}/report${filter}`, reportSchema),
    refetchInterval: 45000,
  });
  const exportCsv = useMutation({
    mutationFn: () => downloadCsv(`/operations/events/${eventId}/report/export${filter}`),
    onError: (e) => toast.error(e.message),
  });
  const data = query.data;
  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3">
        <h2 className="text-xl font-semibold">Báo cáo vận hành</h2>
        <Button variant="outline" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>
          Xuất báo cáo CSV
        </Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const params = new URLSearchParams();
          if (from) params.set('from', vietnamIso(from));
          if (to) params.set('to', vietnamIso(to));
          setFilter(params.size ? '?' + params : '');
        }}
      >
        <label className="space-y-2 text-xs">
          Từ (giờ Việt Nam)
          <Input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="space-y-2 text-xs">
          Đến, không bao gồm
          <Input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button variant="outline">Áp dụng khoảng giờ</Button>
      </form>
      {data ? (
        <>
          <MetricGrid
            items={[
              { label: 'Tổng vé hợp lệ', value: data.totalTickets },
              { label: 'Đã check-in', value: data.checkedIn },
              { label: 'Chưa đến', value: data.notArrived },
            ]}
          />
          <p className="text-sm text-muted-foreground">
            {data.finalized
              ? `Đã chốt cửa vào. Tỷ lệ khách không đến: ${((data.noShowRate ?? 0) * 100).toFixed(1)}%.`
              : 'Cổng chưa kết thúc; số khách chưa đến còn có thể thay đổi.'}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['Doanh thu gộp', data.grossRevenueVnd],
              ['Đã hoàn tiền', data.refundedVnd],
              ['Doanh thu ròng', data.netRevenueVnd],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 font-semibold">{formatCurrency(Number(value))}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Tổng vé và doanh thu tính toàn sự kiện. Phân tích cổng, nhân viên và giờ cao điểm áp
            dụng khoảng giờ đã chọn.
          </p>
          {data.peak && (
            <p className="text-sm">
              Cao điểm: <strong>{data.peak.label}</strong> · {data.peak.count} khách trong 15 phút.
            </p>
          )}
          <AttendanceChart data={data.hourly} title="Lượt vào theo khung 15 phút" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-3">Cổng</th>
                  <th className="p-3">Nhân viên</th>
                  <th className="p-3">Lượt vào</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr className="border-b" key={`${r.gate}:${r.staff}:${i}`}>
                    <td className="p-3">{r.gate}</td>
                    <td className="p-3">{r.staff}</td>
                    <td className="p-3">{r.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && (
              <p className="p-3 text-sm text-muted-foreground">
                Chưa có lượt vào trong khoảng giờ này.
              </p>
            )}
          </div>
        </>
      ) : (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
    </Card>
  );
}
