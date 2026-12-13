'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import { apiGet, apiRequest } from '@/lib/api-client';
import {
  refundsSchema,
  refundLabels,
  operationResult,
  textareaClass,
  selectClass,
} from '@/lib/operations';
import { formatCurrency } from '@/lib/utils';
import { dateTime } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { QueryNotice } from '@/components/events/event-detail';
import { Pagination } from './operations-ui';
export function Refunds({
  orderId,
  eventId,
  canRequest = false,
  manage = false,
  admin = false,
}: {
  orderId?: string;
  eventId?: string;
  canRequest?: boolean;
  manage?: boolean;
  admin?: boolean;
}) {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState(''),
    [reason, setReason] = useState(''),
    cache = useQueryClient();
  const [review, setReview] = useState<{
      id: string;
      action: string;
      amount: number;
      kind: string;
    } | null>(null),
    [note, setNote] = useState(''),
    [reference, setReference] = useState('');
  const params = new URLSearchParams({
    page: String(page),
    pageSize: '10',
    ...(orderId ? { orderId } : {}),
    ...(eventId ? { eventId } : {}),
    ...(status ? { status } : {}),
  });
  const query = useQuery({
    queryKey: ['operations', 'refunds', params.toString()],
    queryFn: () => apiGet(`/operations/refunds?${params}`, refundsSchema),
    refetchInterval: 15000,
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ['operations'] });
    await cache.invalidateQueries({ queryKey: ['tickets'] });
  };
  const request = useMutation({
    mutationFn: () =>
      apiRequest(
        'POST',
        `/operations/orders/${orderId}/refund`,
        z.object({ id: z.uuid(), status: z.string() }),
        { reason },
      ),
    onSuccess: async () => {
      setReason('');
      toast.success('Đã gửi yêu cầu. Vé tạm ngừng check-in trong thời gian xét duyệt.');
      await refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const decide = useMutation({
    mutationFn: () =>
      apiRequest('POST', `/operations/refunds/${review?.id}/review`, operationResult, {
        action: review?.action,
        note,
        ...(review?.action === 'COMPLETE' ? { paymentReference: reference } : {}),
      }),
    onSuccess: async () => {
      setReview(null);
      setNote('');
      setReference('');
      toast.success('Đã cập nhật yêu cầu hoàn tiền.');
      await refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const existing = query.data?.items.find((r) => r.kind === 'ORDER');
  return (
    <Card className="space-y-5">
      <h2 className="text-xl font-semibold">
        {manage ? 'Quản lý yêu cầu hoàn tiền' : 'Yêu cầu hoàn tiền'}
      </h2>
      <p className="text-sm leading-6 text-muted-foreground">
        Hoàn toàn bộ đơn về người thanh toán. Duyệt yêu cầu sẽ hủy vé; chỉ ghi nhận đã hoàn khi
        ADMIN kiểm tra chuyển tiền thực tế và nhập mã giao dịch. Vé đã chuyển hoặc đã sử dụng cần
        được ban tổ chức xử lý riêng, trừ khi sự kiện bị hủy.
      </p>
      {!orderId && (
        <label className="block max-w-xs space-y-2 text-sm">
          Lọc trạng thái
          <select
            className={selectClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(refundLabels).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
      )}
      {query.data ? (
        <>
          <div className="space-y-4">
            {query.data.items.map((r) => (
              <article key={r.id} className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-semibold">{r.eventTitle}</h3>
                  <span className="text-sm text-primary">{refundLabels[r.status] ?? r.status}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {r.kind === 'PAYMENT_EXCEPTION'
                    ? 'Hoàn khoản thanh toán bất thường; không hủy vé đang hợp lệ.'
                    : 'Hoàn đơn vé'}
                </p>
                <p className="text-lg font-semibold">{formatCurrency(r.amountVnd)}</p>
                <p className="text-xs text-muted-foreground">{dateTime(r.createdAt)}</p>
                <p className="whitespace-pre-wrap text-sm">Lý do: {r.reason}</p>
                {r.reviewNote && (
                  <p className="whitespace-pre-wrap text-sm">Phản hồi: {r.reviewNote}</p>
                )}
                {r.paymentReference && (
                  <p className="break-all text-sm">Mã chuyển hoàn: {r.paymentReference}</p>
                )}
                {manage ? (
                  <p className="break-all text-xs text-muted-foreground">
                    {r.customer.name} · {r.customer.email} · Đơn {r.orderId}
                  </p>
                ) : (
                  <Link className="text-sm text-primary" href={`/checkout/${r.orderId}`}>
                    Xem đơn hàng
                  </Link>
                )}
                {manage && (
                  <div className="flex flex-wrap gap-3">
                    {(r.status === 'REQUESTED'
                      ? ['APPROVE', 'REJECT']
                      : r.status === 'APPROVED' && admin
                        ? ['COMPLETE']
                        : []
                    ).map((action) => (
                      <Button
                        key={action}
                        variant="outline"
                        onClick={() => {
                          setReview({ id: r.id, action, amount: r.amountVnd, kind: r.kind });
                          setNote('');
                          setReference('');
                        }}
                      >
                        {action === 'APPROVE'
                          ? 'Duyệt hoàn tiền'
                          : action === 'REJECT'
                            ? 'Từ chối yêu cầu'
                            : 'Ghi nhận đã chuyển tiền'}
                      </Button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
          {!query.data.items.length && (
            <p className="text-sm text-muted-foreground">Chưa có yêu cầu hoàn tiền.</p>
          )}
          <Pagination
            page={page}
            totalPages={query.data.pagination.totalPages}
            onChange={setPage}
          />
          {canRequest && orderId && (!existing || existing.status === 'REJECTED') && (
            <form
              className="space-y-3 border-t pt-5"
              onSubmit={(e) => {
                e.preventDefault();
                request.mutate();
              }}
            >
              <label className="block space-y-2 text-sm">
                Lý do yêu cầu
                <textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  className={textareaClass}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <Button disabled={request.isPending}>Gửi yêu cầu hoàn toàn bộ đơn</Button>
            </form>
          )}
        </>
      ) : (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
      <Dialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open && !decide.isPending) setReview(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {review?.action === 'COMPLETE'
              ? 'Xác nhận chuyển tiền thực tế'
              : review?.action === 'APPROVE'
                ? 'Duyệt yêu cầu hoàn tiền'
                : 'Từ chối yêu cầu'}
          </DialogTitle>
          <DialogDescription className="mt-3 text-sm">
            {review?.action === 'COMPLETE'
              ? `Chỉ xác nhận sau khi đã chuyển ${formatCurrency(review.amount)} và kiểm tra chứng từ. Website lưu xác nhận này, không tự chuyển tiền.`
              : review?.action === 'APPROVE'
                ? review.kind === 'PAYMENT_EXCEPTION'
                  ? 'Duyệt hoàn khoản thanh toán bất thường. Vé hợp lệ hiện có được giữ nguyên.'
                  : 'Toàn bộ vé trong đơn sẽ bị hủy. Tiền vẫn chờ chuyển hoàn.'
                : 'Nhập lý do để người mua biết kết quả xét duyệt.'}
          </DialogDescription>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              decide.mutate();
            }}
          >
            <label className="block space-y-2 text-sm">
              Ghi chú xét duyệt
              <textarea
                required
                minLength={10}
                maxLength={1000}
                className={textareaClass}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            {review?.action === 'COMPLETE' && (
              <label className="block space-y-2 text-sm">
                Mã giao dịch chuyển hoàn
                <Input
                  required
                  minLength={5}
                  maxLength={150}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
            )}
            <Button disabled={decide.isPending}>Xác nhận xử lý hoàn tiền</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
