'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiGet, apiRequest } from '@/lib/api-client';
import {
  emailDeliveriesSchema,
  selectClass,
  textareaClass,
  operationResult,
} from '@/lib/operations';
import { dateTime } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { QueryNotice } from '@/components/events/event-detail';
import { Pagination } from './operations-ui';
const labels: Record<string, string> = {
  PENDING: 'Đang chờ',
  SENDING: 'Đang gửi',
  SENT: 'Dịch vụ đã nhận gửi',
  FAILED: 'Gửi thất bại',
};
export function EmailDeliveries() {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState(''),
    [retryId, setRetryId] = useState<string | null>(null),
    [reason, setReason] = useState(''),
    cache = useQueryClient();
  const params = new URLSearchParams({
    page: String(page),
    pageSize: '20',
    ...(status ? { status } : {}),
  });
  const query = useQuery({
    queryKey: ['operations', 'email', params.toString()],
    queryFn: () => apiGet(`/operations/email-deliveries?${params}`, emailDeliveriesSchema),
    refetchInterval: 15000,
  });
  const retry = useMutation({
    mutationFn: () =>
      apiRequest('POST', `/operations/email-deliveries/${retryId}/retry`, operationResult, {
        reason,
      }),
    onSuccess: async () => {
      setRetryId(null);
      setReason('');
      toast.success('Đã xếp hàng gửi lại email.');
      await cache.invalidateQueries({ queryKey: ['operations', 'email'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Theo dõi gửi email</h1>
      <p className="text-sm text-muted-foreground">
        Biên nhận vé, nhắc lịch, chuyển vé và thay đổi sự kiện được lưu cùng giao dịch, sau đó gửi
        nền. Trạng thái dịch vụ đã nhận gửi chưa xác nhận người nhận đã đọc.
      </p>
      {query.data && (
        <Card>
          <p className={query.data.enabled ? 'text-success' : 'text-warning'}>
            {query.data.enabled
              ? 'Đã bật dịch vụ gửi email.'
              : 'Chưa bật dịch vụ email. Thông báo trong website vẫn hoạt động; email giữ trong hàng đợi.'}
          </p>
        </Card>
      )}
      <label className="block max-w-xs space-y-2 text-sm">
        Trạng thái gửi
        <select
          className={selectClass}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Mọi trạng thái</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {query.data ? (
        <>
          {!query.data.items.length && <Card>Không có email phù hợp.</Card>}
          {query.data.items.map((mail) => (
            <Card key={mail.id} className="space-y-2">
              <div className="flex flex-wrap justify-between gap-3">
                <h2 className="font-semibold">{mail.subject}</h2>
                <span className="text-sm text-primary">{labels[mail.status]}</span>
              </div>
              <p className="break-all text-sm">{mail.to}</p>
              <p className="text-xs text-muted-foreground">
                Tạo: {dateTime(mail.createdAt)} · {mail.attempts} lần thử
                {mail.sentAt ? ` · Gửi: ${dateTime(mail.sentAt)}` : ''}
              </p>
              {mail.lastError && <p className="text-xs text-warning">Mã lỗi: {mail.lastError}</p>}
              {mail.status === 'FAILED' && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setRetryId(mail.id);
                    setReason('');
                  }}
                >
                  Xếp hàng gửi lại
                </Button>
              )}
            </Card>
          ))}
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
        open={!!retryId}
        onOpenChange={(open) => {
          if (!open && !retry.isPending) setRetryId(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Gửi lại email đã lỗi</DialogTitle>
          <DialogDescription className="mt-3 text-sm">
            Kiểm tra cấu hình dịch vụ và lịch sử gửi trước khi thử lại. Nếu kết quả gửi trước không
            rõ ràng, kiểm tra trên dịch vụ email để tránh gửi trùng.
          </DialogDescription>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              retry.mutate();
            }}
          >
            <label className="block space-y-2 text-sm">
              Lý do gửi lại
              <textarea
                required
                minLength={10}
                maxLength={1000}
                className={textareaClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button disabled={retry.isPending}>Xác nhận xếp hàng</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
