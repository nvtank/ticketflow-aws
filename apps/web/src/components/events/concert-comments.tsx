'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CornerUpLeft, MessageCircle, Pencil, Send, Star, Trash2, X } from 'lucide-react';
import { z } from 'zod';
import { apiGet, apiRequest, eventListSchema } from '@/lib/api-client';
import { useAuthState } from '@/stores/auth';
import { QueryNotice } from '@/components/ui/query-notice';
import { Button } from '@/components/ui/button';

const commentSchema = z.object({
  id: z.string(),
  author: z.object({ id: z.string(), name: z.string() }).nullable(),
  message: z.string(),
  sampleName: z.string().nullable(),
  sampleRating: z.number().nullable(),
  replyTo: z.object({ name: z.string(), message: z.string(), sample: z.boolean() }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const responseSchema = z.object({
  items: z.array(commentSchema),
  pagination: eventListSchema.shape.pagination,
});
type Comment = z.infer<typeof commentSchema>;
type Action = { type: 'edit' | 'reply' | 'delete'; item: Comment };
const name = (comment: Comment) => comment.author?.name ?? comment.sampleName ?? 'Khán giả';
const date = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function ConcertComments({ eventId, slug }: { eventId: string; slug: string }) {
  const user = useAuthState((s) => s.user);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const client = useQueryClient();
  const prefix = ['event-comments', eventId];
  const path = '/events/' + eventId + '/comments';
  const query = useQuery({
    queryKey: [...prefix, page],
    queryFn: ({ signal }) =>
      apiGet(path + '?page=' + page + '&pageSize=5', responseSchema, { signal, anonymous: true }),
  });
  const login = '/login?next=' + encodeURIComponent('/events/' + slug + '#comments');
  const pages = query.data?.pagination;
  const submit = useMutation({
    mutationFn: () => {
      const ok = z.object({ id: z.string() });
      if (action?.type === 'delete') return apiRequest('DELETE', path + '/' + action.item.id, ok);
      if (action?.type === 'edit')
        return apiRequest('PATCH', path + '/' + action.item.id, ok, { message: draft.trim() });
      return apiRequest('POST', path, ok, { message: draft.trim(), replyToId: action?.item.id });
    },
    onSuccess: async () => {
      if (action?.type !== 'delete') setDraft('');
      if (!action || action.type === 'reply') setPage(1);
      else if (action.type === 'delete' && query.data?.items.length === 1)
        setPage((p) => Math.max(1, p - 1));
      setAction(null);
      await client.invalidateQueries({ queryKey: prefix });
    },
  });
  function start(next: Action | null) {
    submit.reset();
    if (action?.type === 'edit' || next?.type === 'edit')
      setDraft(next?.type === 'edit' ? next.item.message : '');
    setAction(next);
    if (next && next.type !== 'delete') {
      field.current?.focus({ preventScroll: true });
      field.current?.scrollIntoView({ block: 'center' });
    }
  }
  function turn(next: number) {
    setPage(next);
    document.getElementById('comments')?.scrollIntoView();
  }
  return (
    <section id="comments" className="min-w-0 scroll-mt-24">
      <p className="eyebrow">Cộng đồng · {pages?.total ?? '…'} bình luận</p>
      <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight">
        Hẹn nhau ở khán đài
      </h2>
      <p className="mt-3 text-sm leading-6 text-ink-soft">
        Chia sẻ kỷ niệm hoặc tìm bạn đi cùng. Nhận xét có nhãn “Mẫu” chỉ để minh họa và không tính
        vào điểm đánh giá.
      </p>
      {user ? (
        <form
          className="mt-6 rounded-2xl border border-ink/20 bg-paper-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() && !submit.isPending && action?.type !== 'delete') submit.mutate();
          }}
        >
          {action && action.type !== 'delete' && (
            <div className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold">
              {action.type === 'edit' ? 'Sửa bình luận' : 'Trả lời ' + name(action.item)}
              <button type="button" aria-label="Hủy" onClick={() => start(null)}>
                <X size={18} />
              </button>
            </div>
          )}
          <textarea
            ref={field}
            aria-label="Nội dung bình luận"
            rows={3}
            maxLength={1000}
            required
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={submit.isPending}
            placeholder="Bạn mong chờ điều gì ở đêm diễn này?"
            className="w-full resize-y rounded-lg border border-ink/15 bg-paper p-3 text-base leading-6"
          />
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-ink-soft">{draft.length}/1000</span>
            <Button
              type="submit"
              disabled={!draft.trim() || submit.isPending || action?.type === 'delete'}
            >
              <Send size={16} />
              {action?.type === 'edit'
                ? 'Lưu thay đổi'
                : action?.type === 'reply'
                  ? 'Gửi trả lời'
                  : 'Gửi bình luận'}
            </Button>
          </div>
        </form>
      ) : (
        <Link
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-paper no-underline hover:bg-ink-soft"
          href={login}
        >
          <MessageCircle size={17} />
          Đăng nhập để bình luận
        </Link>
      )}
      {submit.error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {submit.error.message}
        </p>
      )}
      {!query.data ? (
        <QueryNotice
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        />
      ) : (
        <div className="mt-5 divide-y divide-ink/15">
          {query.data.items.length === 0 && (
            <p className="py-5 text-sm">Hãy mở đầu cuộc trò chuyện.</p>
          )}
          {query.data.items.map((comment) => {
            const mine = user && user.id === comment.author?.id;
            return (
              <article key={comment.id} className="flex min-w-0 gap-3 py-5 sm:gap-4">
                <div
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-ink font-display text-lg text-paper"
                >
                  {name(comment).slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 grow wrap-anywhere">
                  <header className="flex flex-wrap items-center gap-2 text-sm">
                    <strong>{name(comment)}</strong>
                    {comment.sampleName && (
                      <span className="rounded bg-paper-3 px-2 py-0.5 font-mono text-[11px] font-semibold">
                        Mẫu
                      </span>
                    )}
                    {comment.sampleRating && (
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-bold">
                        <Star size={14} fill="#ffb535" />
                        {comment.sampleRating}/5
                      </span>
                    )}
                    <time className="text-xs text-ink-soft sm:ml-auto" dateTime={comment.createdAt}>
                      {date.format(new Date(comment.createdAt))}
                      {comment.author && comment.createdAt !== comment.updatedAt ? ' · Đã sửa' : ''}
                    </time>
                  </header>
                  {comment.replyTo && (
                    <blockquote className="mt-3 line-clamp-2 border-l-2 border-ink/30 pl-3 text-xs leading-5 text-ink-soft">
                      <b>
                        {comment.replyTo.name}
                        {comment.replyTo.sample ? ' (Mẫu)' : ''}
                      </b>{' '}
                      · {comment.replyTo.message}
                    </blockquote>
                  )}
                  <p className="mt-2 text-sm leading-6 whitespace-pre-wrap">{comment.message}</p>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs font-semibold text-ink-soft [&_button]:inline-flex [&_button]:items-center [&_button]:gap-1 [&_button]:py-2 [&_button:hover]:text-ink">
                    {user ? (
                      <button
                        disabled={submit.isPending}
                        onClick={() => start({ type: 'reply', item: comment })}
                      >
                        <CornerUpLeft size={14} /> Trả lời
                      </button>
                    ) : (
                      <Link className="inline-flex items-center gap-1 py-2" href={login}>
                        <CornerUpLeft size={14} />
                        Trả lời
                      </Link>
                    )}
                    {mine && (
                      <>
                        <button
                          disabled={submit.isPending}
                          onClick={() => start({ type: 'edit', item: comment })}
                        >
                          <Pencil size={13} /> Sửa
                        </button>
                        <button
                          disabled={submit.isPending}
                          onClick={() => start({ type: 'delete', item: comment })}
                        >
                          <Trash2 size={13} /> Xóa
                        </button>
                      </>
                    )}
                    {action?.type === 'delete' && action.item.id === comment.id && (
                      <div className="flex w-full flex-wrap items-center gap-4">
                        Xóa bình luận này?
                        <button
                          className="text-danger"
                          disabled={submit.isPending}
                          onClick={() => submit.mutate()}
                        >
                          Xác nhận xóa
                        </button>
                        <button disabled={submit.isPending} onClick={() => start(null)}>
                          Hủy
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {pages && pages.totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-ink/20 pt-4">
          <Button
            variant="ghost"
            disabled={page === 1 || submit.isPending}
            onClick={() => turn(page - 1)}
          >
            Trang trước
          </Button>
          <span className="font-mono text-xs">
            {page} / {pages.totalPages}
          </span>
          <Button
            variant="ghost"
            disabled={page >= pages.totalPages || submit.isPending}
            onClick={() => turn(page + 1)}
          >
            Trang sau
          </Button>
        </div>
      )}
    </section>
  );
}
