'use client';

import { useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { apiGet, apiRequest } from '@/lib/api-client';

const threads = z.array(z.object({ id: z.uuid(), title: z.string(), updatedAt: z.iso.datetime() }));

export function Conversations({
  owner,
  back,
  open,
  active,
}: {
  owner: string;
  back: () => void;
  open: (id: string) => void;
  active?: string;
}) {
  const [confirm, setConfirm] = useState<string>();
  const list = useInfiniteQuery({
    queryKey: ['assistant-conversations', owner],
    initialPageParam: '',
    queryFn: ({ signal, pageParam }) =>
      apiGet('/assistant/conversations' + (pageParam ? '?before=' + pageParam : ''), threads, {
        signal,
      }),
    getNextPageParam: (last) => (last.length === 25 ? last.at(-1)?.id : undefined),
    gcTime: 0,
    retry: false,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      apiRequest('DELETE', '/assistant/conversations/' + id, z.object({ deleted: z.boolean() })),
    onSuccess: async (_, id) => {
      setConfirm(undefined);
      if (id === active) open('new');
      else await list.refetch();
    },
  });
  return (
    <section className="tf-threads" aria-label="Lịch sử trò chuyện">
      <button onClick={back}>
        <ArrowLeft size={16} /> Lịch sử trò chuyện
      </button>
      {list.isPending && <p>Đang tải lịch sử…</p>}
      {list.isError && <button onClick={() => void list.refetch()}>Tải lại lịch sử</button>}
      {list.data && !list.data.pages[0]?.length && <p>Bạn chưa có hội thoại nào.</p>}
      {list.data?.pages.flat().map((thread) => (
        <div key={thread.id} aria-current={thread.id === active}>
          {confirm === thread.id ? (
            <>
              <span>Xóa hội thoại này?</span>
              <button disabled={remove.isPending} onClick={() => setConfirm(undefined)}>
                Hủy
              </button>
              <button disabled={remove.isPending} onClick={() => remove.mutate(thread.id)}>
                Xóa
              </button>
            </>
          ) : (
            <>
              <button onClick={() => open(thread.id)}>
                <MessageSquare size={16} />
                <span>
                  {thread.title}
                  <small>
                    {new Date(thread.updatedAt).toLocaleString('vi-VN', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </small>
                </span>
              </button>
              <button aria-label={'Xóa ' + thread.title} onClick={() => setConfirm(thread.id)}>
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      ))}
      {remove.isError && <p role="alert">Chưa xóa được hội thoại.</p>}
      {list.hasNextPage && (
        <button disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          Xem thêm hội thoại
        </button>
      )}
    </section>
  );
}
