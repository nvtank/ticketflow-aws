'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { UserRole } from '@tixflow/shared';
import { apiGet, apiRequest } from '@/lib/api-client';
import { transfersSchema, transferLabels, operationResult } from '@/lib/operations';
import { dateTime } from '@/lib/events';
import { AuthGate } from '@/components/auth/auth-gate';
import { AccountNavigation } from '@/components/layout/account-navigation';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { QueryNotice } from '@/components/events/event-detail';
import { Pagination } from './operations-ui';
export function TransfersPage() {
  return (
    <AuthGate roles={[UserRole.CUSTOMER]} embedded>
      <div className="container max-w-3xl space-y-6 py-10">
        <AccountNavigation />
        <Transfers />
      </div>
    </AuthGate>
  );
}
function Transfers() {
  const [page, setPage] = useState(1),
    cache = useQueryClient();
  const query = useQuery({
    queryKey: ['operations', 'transfers', page],
    queryFn: () => apiGet(`/operations/transfers/me?page=${page}&pageSize=10`, transfersSchema),
    refetchInterval: 10000,
  });
  const action = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      apiRequest(
        'POST',
        `/operations/transfers/${id}/${accept ? 'accept' : 'cancel'}`,
        operationResult,
      ),
    onSuccess: async (data) => {
      toast.success(
        data.status === 'ACCEPTED'
          ? 'Đã nhận vé. Mã mới đã có trong Vé của tôi.'
          : data.status === 'EXPIRED'
            ? 'Lời mời đã hết hạn.'
            : 'Đã hủy lời mời.',
      );
      await cache.invalidateQueries({ queryKey: ['operations'] });
      await cache.invalidateQueries({ queryKey: ['tickets'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <>
      <h1 className="text-3xl font-bold">Chuyển & nhận vé</h1>
      <p className="text-sm text-muted-foreground">
        Lời mời có hạn tối đa 24 giờ và kết thúc trước khi sự kiện bắt đầu. Người nhận phải đăng
        nhập đúng tài khoản được mời.
      </p>
      {query.data ? (
        <>
          {!query.data.items.length && <Card>Chưa có lời mời chuyển vé.</Card>}
          {query.data.items.map((t) => (
            <Card key={t.id} className="space-y-3">
              <p className="text-xs font-semibold text-primary">
                {t.incoming ? 'VÉ ĐƯỢC CHUYỂN ĐẾN BẠN' : 'LỜI MỜI BẠN ĐÃ GỬI'}
              </p>
              <h2 className="text-xl font-semibold">
                {t.eventTitle} · {t.seatCode}
              </h2>
              <p className="text-sm">{transferLabels[t.status] ?? t.status}</p>
              <p className="break-all text-xs text-muted-foreground">
                Người nhận: {t.recipientEmail} · Hạn: {dateTime(t.expiresAt)}
              </p>
              {t.status === 'PENDING' && (
                <div className="flex flex-wrap gap-3">
                  {t.incoming && (
                    <Button
                      disabled={action.isPending}
                      onClick={() => action.mutate({ id: t.id, accept: true })}
                    >
                      Chấp nhận nhận vé
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ id: t.id, accept: false })}
                  >
                    {t.incoming ? 'Từ chối nhận vé' : 'Hủy lời mời'}
                  </Button>
                </div>
              )}
              {t.incoming && t.status === 'ACCEPTED' && (
                <Link
                  className="inline-block text-sm text-primary"
                  href={`/my-tickets/${t.ticketId}`}
                >
                  Mở vé đã nhận →
                </Link>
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
    </>
  );
}
