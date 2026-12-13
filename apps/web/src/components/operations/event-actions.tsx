'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api-client';
import { selectClass, textareaClass, vietnamIso } from '@/lib/operations';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
export function EventActions({ eventId, status }: { eventId: string; status: string }) {
  const [action, setAction] = useState('ANNOUNCE'),
    [reason, setReason] = useState(''),
    [startsAt, setStarts] = useState(''),
    [endsAt, setEnds] = useState('');
  const [venueName, setVenueName] = useState(''),
    [venueAddress, setVenueAddress] = useState(''),
    [confirm, setConfirm] = useState(false),
    cache = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      apiRequest(
        'POST',
        `/operations/events/${eventId}/actions`,
        z.object({ updated: z.boolean(), recipients: z.number() }),
        {
          action,
          reason,
          ...(action === 'RESCHEDULE'
            ? { startsAt: vietnamIso(startsAt), endsAt: vietnamIso(endsAt) }
            : {}),
          ...(venueName.trim() && ['ANNOUNCE', 'RESCHEDULE'].includes(action)
            ? { venueName: venueName.trim() }
            : {}),
          ...(venueAddress.trim() && ['ANNOUNCE', 'RESCHEDULE'].includes(action)
            ? { venueAddress: venueAddress.trim() }
            : {}),
        },
      ),
    onSuccess: async (data) => {
      setConfirm(false);
      setReason('');
      toast.success(`Đã cập nhật và tạo thông báo cho ${data.recipients} khách.`);
      await cache.invalidateQueries({ queryKey: ['operations'] });
      await cache.invalidateQueries({ queryKey: ['organizer'] });
    },
    onError: (e) => toast.error(e.message),
  });
  if (!['PUBLISHED', 'POSTPONED'].includes(status)) return null;
  return (
    <Card className="space-y-5">
      <h2 className="text-xl font-semibold">Thông báo, đổi lịch & hủy sự kiện</h2>
      <p className="text-sm text-muted-foreground">
        Thông báo gửi đến người thanh toán và người giữ vé hiện tại. Email được xếp hàng gửi khi
        dịch vụ email đã cấu hình.
      </p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setConfirm(true);
        }}
      >
        <label className="block space-y-2 text-sm">
          Thao tác
          <select
            className={selectClass}
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            <option value="ANNOUNCE">Gửi thông báo</option>
            <option value="POSTPONE">Tạm hoãn, ngừng bán và check-in</option>
            <option value="RESCHEDULE">Công bố lịch mới và mở lại</option>
            <option value="CANCEL">Hủy sự kiện, tạo yêu cầu hoàn tiền</option>
          </select>
        </label>
        {action === 'RESCHEDULE' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-2 text-sm">
              Bắt đầu mới (giờ Việt Nam)
              <Input
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStarts(e.target.value)}
              />
            </label>
            <label className="space-y-2 text-sm">
              Kết thúc mới
              <Input
                type="datetime-local"
                required
                value={endsAt}
                onChange={(e) => setEnds(e.target.value)}
              />
            </label>
          </div>
        )}
        {['ANNOUNCE', 'RESCHEDULE'].includes(action) && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-2 text-sm">
              Tên địa điểm mới, nếu đổi
              <Input
                maxLength={180}
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
              />
            </label>
            <label className="space-y-2 text-sm">
              Địa chỉ mới, nếu đổi
              <Input
                maxLength={500}
                value={venueAddress}
                onChange={(e) => setVenueAddress(e.target.value)}
              />
            </label>
          </div>
        )}
        <label className="block space-y-2 text-sm">
          Nội dung / lý do
          <textarea
            required
            minLength={10}
            maxLength={1000}
            className={textareaClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Button disabled={save.isPending}>Xem và xác nhận thay đổi</Button>
      </form>
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          if (!save.isPending) setConfirm(open);
        }}
      >
        <DialogContent>
          <DialogTitle>Xác nhận cập nhật sự kiện</DialogTitle>
          <DialogDescription className="mt-3 text-sm">
            {action === 'CANCEL'
              ? 'Hủy sự kiện sẽ vô hiệu hóa vé chưa sử dụng, dừng check-in và tạo yêu cầu hoàn toàn bộ đơn đã thanh toán. Đây chưa phải thao tác chuyển tiền hoàn.'
              : action === 'POSTPONE'
                ? 'Sự kiện ngừng bán vé và ngừng check-in cho đến khi công bố lịch mới.'
                : 'Nội dung sẽ được gửi vào thông báo của khách và hàng đợi email.'}
          </DialogDescription>
          <p className="my-4 whitespace-pre-wrap text-sm">{reason}</p>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Xác nhận cập nhật
          </Button>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
