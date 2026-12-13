'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiRequest } from '@/lib/api-client';
import type { gateSchema } from '@/lib/operations';
import { guestsSchema, selectClass, textareaClass, downloadCsv } from '@/lib/operations';
import { admissionSchema } from '@/lib/reporting';
import type { z } from 'zod';
import { dateTime } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { QueryNotice } from '@/components/events/event-detail';
import { Pagination } from './operations-ui';
export function GuestList({
  eventId,
  manage = false,
  gates = [],
}: {
  eventId: string;
  manage?: boolean;
  gates?: z.infer<typeof gateSchema>[];
}) {
  const [search, setSearch] = useState(''),
    [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const [selected, setSelected] = useState<z.infer<typeof guestsSchema>['items'][number] | null>(
      null,
    ),
    [reason, setReason] = useState(''),
    [gateId, setGateId] = useState('');
  const cache = useQueryClient(),
    params = new URLSearchParams({
      page: String(page),
      pageSize: '20',
      ...(q ? { q } : {}),
      ...(status ? { status } : {}),
    });
  const query = useQuery({
    queryKey: ['operations', 'guests', eventId, params.toString()],
    queryFn: () => apiGet(`/operations/events/${eventId}/guests?${params}`, guestsSchema),
    refetchInterval: 30000,
  });
  const manual = useMutation({
    mutationFn: () =>
      apiRequest('POST', `/operations/events/${eventId}/manual-admission`, admissionSchema, {
        ticketId: selected?.id,
        reason,
        ...(gateId ? { gateId } : {}),
      }),
    onSuccess: async () => {
      toast.success('Đã xác nhận vào cổng và lưu lý do hỗ trợ.');
      setSelected(null);
      setReason('');
      await cache.invalidateQueries({ queryKey: ['operations'] });
      await cache.invalidateQueries({ queryKey: ['staff'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const exportCsv = useMutation({
    mutationFn: () => downloadCsv(`/operations/events/${eventId}/guests/export?${params}`),
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Khách tham dự & lịch sử vào cổng</h2>
        {manage && (
          <Button
            variant="outline"
            disabled={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            Xuất danh sách CSV
          </Button>
        )}
      </div>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim());
          setPage(1);
        }}
      >
        <label className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <span className="sr-only">Tìm khách</span>
          <Input
            placeholder="Tên, email, điện thoại, mã vé hoặc mã đơn"
            value={search}
            minLength={search ? 2 : undefined}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Trạng thái vé</span>
          <select
            className={selectClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Mọi trạng thái</option>
            <option value="VALID">Chưa vào</option>
            <option value="USED">Đã vào</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>
        </label>
        <Button type="submit" variant="outline">
          Tìm khách
        </Button>
      </form>
      {query.data ? (
        <>
          <p className="text-xs text-muted-foreground">
            {query.data.pagination.total} vé · thông tin người giữ vé hiện tại
          </p>
          {!query.data.items.length && (
            <p className="text-sm text-muted-foreground">Không có khách khớp bộ lọc.</p>
          )}
          <div className="space-y-3">
            {query.data.items.map((t) => (
              <div className="space-y-3 rounded-xl border p-4" key={t.id}>
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {t.owner.name} · {t.section} / {t.seatCode}
                    </p>
                    <p className="mt-1 break-all text-xs text-muted-foreground">
                      {t.owner.email}
                      {t.owner.phone ? ` · ${t.owner.phone}` : ''}
                    </p>
                  </div>
                  <span
                    className={
                      t.status === 'USED' ? 'text-sm text-success' : 'text-sm text-muted-foreground'
                    }
                  >
                    {t.status === 'USED' ? 'Đã vào' : t.status === 'VALID' ? 'Chưa vào' : 'Đã hủy'}
                  </span>
                </div>
                <p className="break-all font-mono text-xs">{t.code}</p>
                {t.refundStatus && (
                  <p className="text-xs text-warning">Hoàn tiền: {t.refundStatus}</p>
                )}
                {t.checkedInAt && (
                  <p className="text-xs leading-6 text-muted-foreground">
                    {dateTime(t.checkedInAt)} · {t.gate ?? 'Chưa phân cổng'} · {t.staff} ·{' '}
                    {t.method === 'OVERRIDE'
                      ? 'Hỗ trợ có xác nhận'
                      : t.method === 'CODE'
                        ? 'Nhập mã'
                        : 'QR'}
                    {t.reason ? ` · Lý do: ${t.reason}` : ''}
                  </p>
                )}
                {manage &&
                  t.status === 'VALID' &&
                  !['REQUESTED', 'APPROVED', 'COMPLETED'].includes(t.refundStatus ?? '') && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSelected(t);
                        setReason('');
                        setGateId('');
                      }}
                    >
                      Hỗ trợ vào cổng
                    </Button>
                  )}
              </div>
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
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !manual.isPending) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Xác nhận hỗ trợ vào cổng</DialogTitle>
          <DialogDescription className="mt-3 text-sm">
            {selected?.owner.name} · {selected?.section} / {selected?.seatCode}. Kiểm tra thông tin
            khách trước khi xác nhận. Hành động sẽ sử dụng vé và ghi tên bạn cùng lý do vào lịch sử.
          </DialogDescription>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              manual.mutate();
            }}
          >
            {!!gates.length && (
              <label className="block space-y-2 text-sm">
                Cổng vào
                <select
                  required
                  className={selectClass}
                  value={gateId}
                  onChange={(e) => setGateId(e.target.value)}
                >
                  <option value="">Chọn cổng</option>
                  {gates
                    .filter((g) => g.enabled)
                    .map((g) => (
                      <option value={g.id} key={g.id}>
                        {g.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="block space-y-2 text-sm">
              Lý do hỗ trợ
              <textarea
                required
                minLength={10}
                maxLength={500}
                className={textareaClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ví dụ: khách hết pin, đã đối chiếu thông tin đặt vé"
              />
            </label>
            <Button disabled={manual.isPending}>Xác nhận cho khách vào cổng</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
