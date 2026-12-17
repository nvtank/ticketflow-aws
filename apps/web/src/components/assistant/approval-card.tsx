'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { eventDetailSchema } from '@/lib/events';
import { organizationSchema } from '@/lib/reporting';
import { useAuthState } from '@/stores/auth';

export type Approval = {
  id: string;
  title: string;
  updatedAt: string;
} & (
  | {
      kind: 'organization';
      slug: string;
      members: number;
      events: number;
    }
  | {
      kind: 'event';
      startsAt: string;
      organization: { name: string };
      venue: { name: string; city: string };
    }
);

function summary(event: Approval) {
  if (event.kind === 'organization')
    return (
      <>
        <small>Tổ chức · Chờ duyệt</small>
        <strong>{event.title}</strong>
        <small>
          {event.slug} · {event.members} thành viên · {event.events} sự kiện
        </small>
      </>
    );
  return (
    <>
      <small>Sự kiện · Chờ duyệt</small>
      <strong>{event.title}</strong>
      <small>{event.organization.name}</small>
      <small>
        {new Date(event.startsAt).toLocaleString('vi-VN', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: 'Asia/Ho_Chi_Minh',
        })}{' '}
        · {event.venue.name}, {event.venue.city}
      </small>
    </>
  );
}

export function ApprovalCard({
  items,
  close,
  adminId,
  initialReason = '',
}: {
  items: Approval[];
  close: () => void;
  adminId: string;
  initialReason?: string;
}) {
  const [selected, select] = useState<Approval | undefined>(
    items.length === 1 ? items[0] : undefined,
  );
  const [cancelled, cancel] = useState(false);
  const [reason, setReason] = useState(initialReason);
  const validReason = reason.trim().length >= 10 && reason.trim().length <= 500;
  const cache = useQueryClient();
  const approve = useMutation({
    retry: false,
    mutationFn: async (item: Approval) => {
      const user = useAuthState.getState().user;
      if (user?.role !== 'ADMIN' || user.id !== adminId)
        throw Error('Phiên quản trị đã thay đổi. Hãy đăng nhập lại.');
      if (item.kind === 'organization') {
        if (!validReason) throw Error('Lý do cần từ 10 đến 500 ký tự.');
        const result = await apiRequest(
          'PATCH',
          '/admin/organizations/' + item.id + '/review',
          organizationSchema,
          {
            decision: 'APPROVED',
            reason: reason.trim(),
            expectedUpdatedAt: item.updatedAt,
          },
        );
        return { title: result.name, kind: item.kind };
      }
      const result = await apiRequest(
        'PATCH',
        '/admin/events/' + item.id + '/approve',
        eventDetailSchema,
        {
          expectedUpdatedAt: item.updatedAt,
        },
      );
      return { title: result.title, kind: item.kind };
    },
    onSuccess: () => {
      for (const key of ['admin', 'events', 'organizer', 'organizations'])
        void cache.invalidateQueries({ queryKey: [key] });
    },
  });
  if (cancelled) return <small>Đã hủy yêu cầu. Không có thay đổi.</small>;
  if (approve.isSuccess)
    return (
      <p role="status">
        {approve.data.kind === 'organization' ? 'Đã duyệt tổ chức ' : 'Đã duyệt và công bố '}
        <strong>{approve.data.title}</strong>.
      </p>
    );
  return (
    <article className="tf-proposal tf-approval">
      {selected ? (
        <>
          {summary(selected)}
          {selected.kind === 'organization' ? (
            <label className="tf-reason">
              Lý do phê duyệt
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={approve.isPending}
                rows={3}
                placeholder="Nhập lý do để ghi vào nhật ký quản trị"
              />
              <small>
                {validReason ? 'Lý do sẽ được lưu vào nhật ký.' : 'Cần từ 10 đến 500 ký tự.'}
              </small>
            </label>
          ) : (
            <>
              <Link href={'/admin/events/' + selected.id} onClick={close}>
                Xem hồ sơ đầy đủ ↗
              </Link>
              <p>Xác nhận sẽ công bố sự kiện và thông báo cho ban tổ chức.</p>
            </>
          )}
        </>
      ) : (
        items.map((event) => (
          <button key={event.id} onClick={() => select(event)}>
            {summary(event)}
          </button>
        ))
      )}
      {approve.isError && <p role="alert">{approve.error.message}</p>}
      <div className="tf-total">
        <button onClick={() => cancel(true)} disabled={approve.isPending}>
          Hủy
        </button>
        {selected && !approve.isError && (
          <button
            disabled={approve.isPending || (selected.kind === 'organization' && !validReason)}
            onClick={() => approve.mutate(selected)}
          >
            {approve.isPending ? 'Đang duyệt…' : 'Xác nhận duyệt'}
          </button>
        )}
      </div>
    </article>
  );
}
