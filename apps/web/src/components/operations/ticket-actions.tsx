'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api-client';
import { textareaClass } from '@/lib/operations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
export function TicketActions({ id, active }: { id: string; active: boolean }) {
  const [mode, setMode] = useState<'transfer' | 'reissue' | null>(null),
    [email, setEmail] = useState(''),
    [reason, setReason] = useState(''),
    cache = useQueryClient();
  const transfer = useMutation({
    mutationFn: () =>
      apiRequest(
        'POST',
        `/operations/tickets/${id}/transfers`,
        z.object({ id: z.uuid(), status: z.string(), expiresAt: z.string() }),
        { email },
      ),
    onSuccess: async () => {
      setMode(null);
      setEmail('');
      toast.success('Đã gửi lời mời. Vé chỉ đổi chủ khi người nhận chấp nhận.');
      await cache.invalidateQueries({ queryKey: ['operations'] });
    },
    onError: (e) => toast.error(e.message),
  });
  const reissue = useMutation({
    mutationFn: () =>
      apiRequest('POST', `/operations/tickets/${id}/reissue`, z.object({ reissued: z.boolean() }), {
        reason,
      }),
    onSuccess: async () => {
      setMode(null);
      setReason('');
      toast.success('Đã thu hồi mã cũ và cấp mã vé mới.');
      await cache.invalidateQueries({ queryKey: ['tickets'] });
      await cache.invalidateQueries({ queryKey: ['operations'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-4 border-t pt-5">
      <div className="flex flex-wrap gap-3">
        {active && (
          <>
            <Button variant="outline" onClick={() => setMode('transfer')}>
              Chuyển vé cho bạn bè
            </Button>
            <Button variant="outline" onClick={() => setMode('reissue')}>
              Cấp lại mã vé
            </Button>
          </>
        )}
        <Link
          className="inline-flex items-center text-sm text-primary"
          href="/my-tickets/transfers"
        >
          Quản lý lời mời chuyển vé →
        </Link>
      </div>
      <Dialog
        open={!!mode}
        onOpenChange={(open) => {
          if (!open && !transfer.isPending && !reissue.isPending) setMode(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {mode === 'transfer' ? 'Chuyển vé cho bạn bè' : 'Thu hồi mã cũ và cấp lại vé'}
          </DialogTitle>
          <DialogDescription className="mt-3 text-sm">
            {mode === 'transfer'
              ? 'Người nhận cần tài khoản khách hàng với email này. Khi họ chấp nhận, vé đổi chủ và mọi QR, mã nhập tay cũ đều hết hiệu lực. Thông tin đơn thanh toán vẫn thuộc người mua ban đầu.'
              : 'Dùng khi nghi ngờ lộ QR hoặc mã vé. Mã cũ và lời mời chuyển vé đang chờ sẽ bị hủy; ghế và quyền sở hữu giữ nguyên.'}
          </DialogDescription>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'transfer') transfer.mutate();
              else reissue.mutate();
            }}
          >
            {mode === 'transfer' ? (
              <label className="block space-y-2 text-sm">
                Email người nhận
                <Input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            ) : (
              <label className="block space-y-2 text-sm">
                Lý do cấp lại
                <textarea
                  required
                  minLength={10}
                  maxLength={500}
                  className={textareaClass}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            <Button disabled={transfer.isPending || reissue.isPending}>
              {mode === 'transfer' ? 'Gửi lời mời chuyển vé' : 'Xác nhận thu hồi và cấp lại'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
