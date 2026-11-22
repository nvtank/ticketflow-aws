'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { UserRole } from '@tixflow/shared';
import { CheckCircle2, Clock3, CircleAlert } from 'lucide-react';
import { AuthGate } from '@/components/auth/auth-gate';
import { apiGet } from '@/lib/api-client';
import { paymentSchema } from '@/lib/payments';
import { orderSchema } from '@/lib/booking';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryNotice } from '@/components/events/event-detail';
import { TicketPrinter } from '@/components/ticket/TicketPrinter';
import { formatCurrency } from '@/lib/utils';

export function PaymentResult({ id }: { id: string | null }) {
  return (
    <AuthGate roles={[UserRole.CUSTOMER]} embedded>
      <Result id={id} />
    </AuthGate>
  );
}

function Result({ id }: { id: string | null }) {
  const query = useQuery({
    queryKey: ['payments', id],
    queryFn: () => apiGet(`/payments/${id}/status`, paymentSchema),
    enabled: !!id,
    refetchOnMount: 'always',
    retry: false,
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? 5000 : false),
  });

  const paidOrderId =
    query.data?.status === 'SUCCEEDED' && query.data.orderStatus === 'PAID'
      ? query.data.orderId
      : null;

  const orderQuery = useQuery({
    queryKey: ['orders', 'printed-preview', paidOrderId],
    queryFn: () => apiGet(`/orders/${paidOrderId}`, orderSchema),
    enabled: !!paidOrderId,
    retry: false,
  });

  if (!id)
    return (
      <div className="stage-container max-w-2xl py-16">
        <Card>
          <h1 className="font-display text-2xl font-bold">Thiếu mã thanh toán</h1>
          <p className="my-4 text-ink-soft">Mở đơn hàng của bạn để kiểm tra trạng thái.</p>
          <Button asChild>
            <Link href="/profile">Lịch sử đơn hàng</Link>
          </Button>
        </Card>
      </div>
    );

  if (!query.data)
    return (
      <div className="stage-container max-w-2xl py-16">
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      </div>
    );

  const p = query.data;
  const paid = p.status === 'SUCCEEDED' && p.orderStatus === 'PAID';
  const review = p.status === 'REFUND_REQUIRED';
  const pending = p.status === 'PENDING';
  const Icon = paid ? CheckCircle2 : pending ? Clock3 : CircleAlert;
  const order = orderQuery.data;
  const firstItem = order?.items[0];

  return (
    <div className="stage-container max-w-4xl space-y-8 py-12">
      {/* Celebratory Ticket Printer moment on confirmed payment */}
      {paid && (
        <TicketPrinter
          concert={{
            id: order?.eventId ?? p.orderId,
            slug: order?.event.slug ?? 'concert',
            title: order?.event.title ?? 'Vé Concert TikFlow',
            startsAt: order?.event.startsAt ?? new Date().toISOString(),
            venueName: order?.event.venueName ?? 'Sân khấu TikFlow',
          }}
          seat={{
            section: firstItem?.section ?? 'VIP FLOOR',
            seatCode: firstItem?.code ?? 'A01',
            priceVnd: firstItem?.priceVnd ?? p.amountVnd,
          }}
          orderCode={p.orderId.slice(0, 12).toUpperCase()}
          statusLabel="ĐÃ PHÁT HÀNH"
          variant="festival-holo"
        />
      )}

      <Card className="mx-auto max-w-2xl space-y-5">
        <Icon
          aria-hidden
          className={`size-11 ${paid ? 'text-success' : pending ? 'text-info' : review ? 'text-warning' : 'text-danger'}`}
        />
        <h1 className="font-display text-3xl font-bold">
          {paid
            ? 'Thanh toán đã được xác nhận'
            : review
              ? 'Giao dịch cần xử lý hoàn tiền'
              : pending
                ? 'Đang chờ xác nhận thanh toán'
                : 'Thanh toán chưa hoàn tất'}
        </h1>
        <p className="leading-7 text-ink-soft">
          {paid
            ? 'Vé đã được in và phát hành trực tiếp vào tài khoản của bạn. Bạn có thể tải bản PNG lưu niệm ở phía trên hoặc mở mục "Vé của tôi" để xem mã QR check-in.'
            : review
              ? p.orderStatus === 'PAID'
                ? 'Đơn đã có vé hợp lệ và có khoản tiền thêm cần đối soát hoàn lại. Các vé đã phát hành vẫn được giữ nguyên. Việc hoàn tiền cần được xử lý riêng.'
                : 'Máy chủ đã ghi nhận tiền nhưng đơn không đủ điều kiện phát hành vé. Giao dịch được đánh dấu để xử lý hoàn tiền; đây chưa phải xác nhận đã hoàn tiền.'
              : pending
                ? 'Máy chủ chưa xác nhận thanh toán thành công. Trang sẽ tự kiểm tra lại; chỉ chuyển hướng về đây không làm đơn thành công.'
                : 'Giao dịch đã thất bại hoặc bị hủy theo kết quả máy chủ xác minh.'}
        </p>
        <p className="font-mono font-semibold">Số tiền: {formatCurrency(p.amountVnd)}</p>
        <p className="break-all font-mono text-xs text-ink-soft">Mã thanh toán: {p.id}</p>
        {query.isError && (
          <p role="alert" className="text-sm text-danger">
            Chưa thể đồng bộ với nhà cung cấp. Kết quả dưới đây là lần xác minh gần nhất.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {paid && (
            <Button asChild variant="stub">
              <Link href="/my-tickets">Xem vé của tôi</Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href={`/checkout/${p.orderId}`}>Xem đơn hàng</Link>
          </Button>
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Kiểm tra lại
          </Button>
        </div>
      </Card>
    </div>
  );
}
