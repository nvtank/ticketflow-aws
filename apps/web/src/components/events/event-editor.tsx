'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Sparkles, Check } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiRequest } from '@/lib/api-client';
import {
  eventFormSchema,
  eventDetailSchema,
  vnInput,
  categoryLabel,
  type EventDetail,
} from '@/lib/events';
import { ticketArtworkImages } from '@/lib/images';
import { STAGE_PALETTE } from '@/lib/colors';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { QueryNotice } from './event-detail';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import {
  defaultTemplateForCategory,
  TICKET_TEMPLATE_LIST,
  type TicketTemplateId,
} from '@/components/ticket/ticketTemplates';
import { cn } from '@/lib/utils';

const organizationsSchema = z.array(
  z.object({ id: z.string(), name: z.string(), status: z.string() }),
);

const fieldClass =
  'w-full rounded-[10px] border border-ink/20 bg-paper px-3.5 py-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-offset-2 focus-visible:outline-accent';

type Values = z.infer<typeof eventFormSchema>;

export function EventEditor({ event }: { event?: EventDetail }) {
  const router = useRouter();
  const cache = useQueryClient();

  const organizations = useQuery({
    queryKey: ['organizations', 'mine'],
    queryFn: () => apiGet('/organizations/me', organizationsSchema),
  });

  const [baseTime] = useState(() => Date.now());
  const future = (days: number) => vnInput(new Date(baseTime + days * 86400000).toISOString());

  const [ticketTemplate, setTicketTemplate] = useState<TicketTemplateId>(() =>
    defaultTemplateForCategory(event?.category ?? 'MUSIC'),
  );
  const [ticketAccent, setTicketAccent] = useState<string>(STAGE_PALETTE[0]);

  const form = useForm<Values>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: event
      ? {
          organizationId: event.organization.id,
          title: event.title,
          description: event.description,
          category: event.category as Values['category'],
          venueName: event.venue.name,
          address: event.venue.address,
          city: event.city,
          startsAt: vnInput(event.startsAt),
          endsAt: vnInput(event.endsAt),
          salesStartAt: vnInput(event.salesStartAt),
          salesEndAt: vnInput(event.salesEndAt),
          coverUrl: event.coverUrl?.startsWith('/catalog/') && typeof window !== 'undefined'
            ? new URL(event.coverUrl,window.location.origin).href : event.coverUrl ?? '',
          galleryUrls: event.galleryUrls.join('\n'),
          ticketPolicy: event.ticketPolicy,
          maxTicketsPerOrder: event.maxTicketsPerOrder,
        }
      : {
          organizationId: '',
          title: '',
          description: '',
          category: 'MUSIC',
          venueName: '',
          address: '',
          city: '',
          startsAt: future(30),
          endsAt: future(31),
          salesStartAt: future(1),
          salesEndAt: future(29),
          coverUrl: '',
          galleryUrls: '',
          ticketPolicy: '',
          maxTicketsPerOrder: 4,
        },
  });

  // Live form values driving realtime ConcertTicket preview
  const liveValues = useWatch({ control: form.control });

  const save = useMutation({
    mutationFn: (values: Values) => {
      const input = {
        title: values.title,
        description: values.description,
        category: values.category,
        venue: { name: values.venueName, address: values.address, city: values.city },
        startsAt: new Date(values.startsAt + '+07:00').toISOString(),
        endsAt: new Date(values.endsAt + '+07:00').toISOString(),
        salesStartAt: new Date(values.salesStartAt + '+07:00').toISOString(),
        salesEndAt: new Date(values.salesEndAt + '+07:00').toISOString(),
        coverUrl: values.coverUrl || null,
        galleryUrls: values.galleryUrls
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        ticketPolicy: values.ticketPolicy,
        maxTicketsPerOrder: values.maxTicketsPerOrder,
      };
      return event
        ? apiRequest('PATCH', `/organizer/events/${event.id}`, eventDetailSchema, input)
        : apiRequest('POST', '/organizer/events', eventDetailSchema, {
            ...input,
            organizationId: values.organizationId,
          });
    },
    onSuccess: async (saved) => {
      toast.success('Đã lưu bản nháp sự kiện.');
      await cache.invalidateQueries({ queryKey: ['organizer'] });
      router.push(`/organizer/events/${saved.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  if (!organizations.data)
    return (
      <QueryNotice
        pending={organizations.isPending}
        error={organizations.error}
        retry={() => void organizations.refetch()}
      />
    );

  const selectedOrgName =
    organizations.data.find((o) => o.id === liveValues.organizationId)?.name ||
    event?.organization.name ||
    'BAN TỔ CHỨC';

  const pickLocalArtwork = (src: string, suggestedAccent: string) => {
    const fullUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${src}` : `http://127.0.0.1:3000${src}`;
    form.setValue('coverUrl', fullUrl, { shouldValidate: true, shouldDirty: true });
    setTicketAccent(suggestedAccent);
  };

  const text = (key: keyof Values, label: string, type = 'text') => (
    <div key={key}>
      <label htmlFor={key} className="mb-2 block text-sm font-medium text-ink">
        {label}
      </label>
      <Input
        id={key}
        type={type}
        {...form.register(key, { valueAsNumber: type === 'number' })}
        aria-invalid={!!form.formState.errors[key]}
        aria-describedby={`${key}-error`}
      />
      <p id={`${key}-error`} className="mt-1 text-xs text-danger">
        {form.formState.errors[key]?.message}
      </p>
    </div>
  );

  const area = (key: 'description' | 'ticketPolicy' | 'galleryUrls', label: string) => (
    <div>
      <label htmlFor={key} className="mb-2 block text-sm font-medium text-ink">
        {label}
      </label>
      <textarea
        id={key}
        rows={key === 'description' ? 5 : 3}
        className={fieldClass}
        {...form.register(key)}
        aria-invalid={!!form.formState.errors[key]}
        aria-describedby={`${key}-error`}
      />
      <p id={`${key}-error`} className="mt-1 text-xs text-danger">
        {form.formState.errors[key]?.message}
      </p>
    </div>
  );

  const previewIsoDate = liveValues.startsAt
    ? new Date(`${liveValues.startsAt}+07:00`).toISOString()
    : new Date(baseTime + 30 * 86400000).toISOString();

  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(440px,0.95fr)]">
      {/* Left column: Event Creation / Edit Form (100% original API + Zod logic preserved) */}
      <Card>
        <form
          noValidate
          onSubmit={form.handleSubmit((values) => save.mutate(values))}
          className="space-y-6"
        >
          <div>
            <label htmlFor="organizationId" className="block text-sm font-medium text-ink">
              Tổ chức
            </label>
            <select
              id="organizationId"
              aria-describedby="organizationId-error"
              {...form.register('organizationId')}
              disabled={!!event}
              className={fieldClass + ' mt-2'}
            >
              <option value="">Chọn tổ chức đã được duyệt</option>
              {organizations.data
                .filter((o) => o.status === 'APPROVED')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
            </select>
            <span id="organizationId-error" className="mt-1 block text-xs text-danger">
              {form.formState.errors.organizationId?.message}
            </span>
          </div>

          {text('title', 'Tên sự kiện')}

          <div>
            <label htmlFor="category" className="block text-sm font-medium text-ink">
              Danh mục
            </label>
            <select id="category" {...form.register('category')} className={fieldClass + ' mt-2'}>
              {Object.entries(categoryLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {area('description', 'Mô tả sự kiện')}

          <div className="grid gap-5 sm:grid-cols-2">
            {text('venueName', 'Tên địa điểm')}
            {text('city', 'Thành phố')}
            <div className="sm:col-span-2">{text('address', 'Địa chỉ')}</div>
          </div>

          <p className="ds-mono text-ink-soft">Ngày giờ theo múi giờ Việt Nam (UTC+7).</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {text('startsAt', 'Bắt đầu sự kiện', 'datetime-local')}
            {text('endsAt', 'Kết thúc sự kiện', 'datetime-local')}
            {text('salesStartAt', 'Bắt đầu bán vé', 'datetime-local')}
            {text('salesEndAt', 'Kết thúc bán vé', 'datetime-local')}
          </div>

          {/* Portrait/Square Artwork Picker from public/images */}
          <div className="rounded-xl border border-dashed border-ink/25 bg-paper p-4">
            <p className="ds-mono text-accent">CHỌN ARTWORK CHO VÉ (CHỈ ẢNH DỌC / VUÔNG)</p>
            <p className="mt-1 text-xs text-ink-soft">
              Nhấn vào một poster từ thư viện <code>public/images</code> để gắn làm ảnh bìa & tự
              động đồng bộ màu vé.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
              {ticketArtworkImages.slice(0, 10).map((img) => {
                const isSelected = Boolean(liveValues.coverUrl?.endsWith(img.src));
                return (
                  <button
                    key={img.src}
                    type="button"
                    onClick={() => pickLocalArtwork(img.src, img.accentColor)}
                    className={cn(
                      'group relative aspect-[3/4] overflow-hidden rounded-lg border-2 transition-all',
                      isSelected
                        ? 'border-accent ring-2 ring-highlight'
                        : 'border-ink/15 hover:border-ink',
                    )}
                  >
                    <Image
                      src={img.src}
                      alt={img.alt}
                      fill
                      loading="lazy"
                      placeholder="blur"
                      blurDataURL={img.blurDataURL}
                      sizes="110px"
                      className="object-cover object-[50%_20%]"
                    />
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-accent text-white">
                        <Check className="size-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {text('coverUrl', 'URL ảnh bìa (tự điền khi chọn artwork trên hoặc nhập URL)', 'url')}
          {area('galleryUrls', 'Ảnh giới thiệu (mỗi dòng một URL http/https)')}
          {area('ticketPolicy', 'Chính sách mua và hoàn vé')}
          {text('maxTicketsPerOrder', 'Số vé tối đa mỗi đơn', 'number')}

          <p className="text-xs text-ink-soft">
            Lưu nháp chưa công bố sự kiện. Cấu hình ghế rồi gửi duyệt ở bước tiếp theo.
          </p>
          <Button type="submit" variant="stub" size="lg" loading={save.isPending} disabled={save.isPending}>
            {save.isPending ? 'Đang lưu…' : 'Lưu bản nháp'}
          </Button>
        </form>
      </Card>

      {/* Right sticky column: Realtime ConcertTicket Preview */}
      <aside className="space-y-5 xl:sticky xl:top-24">
        <Card className="border-dashed border-ink/25 bg-paper-2/90">
          <div className="mb-4 flex items-center justify-between gap-2">
            <span className="ds-mono inline-flex items-center gap-1.5 text-accent">
              <Sparkles className="size-3.5" /> XEM TRƯỚC VÉ REALTIME
            </span>
            <span className="ds-mono text-ink-soft">TỰ ĐỘNG CẬP NHẬT</span>
          </div>

          <ConcertTicket
            concert={{
              id: event?.id ?? 'draft-preview',
              slug: event?.slug ?? 'draft-concert',
              title: liveValues.title || 'Tên Concert Của Bạn',
              artist: selectedOrgName,
              category: liveValues.category || 'MUSIC',
              startsAt: previewIsoDate,
              venueName: liveValues.venueName || 'Nhà Hát / Sân Vận Động',
              city: liveValues.city || 'Hà Nội',
              address: liveValues.address || 'Địa chỉ sự kiện',
              coverUrl: liveValues.coverUrl || undefined,
              accentColor: ticketAccent,
            }}
            seat={{
              section: 'VIP FLOOR',
              row: 'A',
              seatCode: 'A01',
              gate: 'CỔNG 01',
              tier: categoryLabel[liveValues.category ?? 'MUSIC'] ?? 'LIVE',
              priceVnd: 1200000,
            }}
            variant={ticketTemplate}
            interactive
            tearable={false}
            compact
          />

          {/* Live Template & Color Controls */}
          <div className="mt-6 space-y-4 border-t border-dashed border-ink/20 pt-5">
            <div>
              <p className="ds-mono mb-2 text-ink-soft">MẪU THIẾT KẾ VÉ</p>
              <div className="grid grid-cols-2 gap-2">
                {TICKET_TEMPLATE_LIST.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTicketTemplate(tpl.id)}
                    aria-pressed={ticketTemplate === tpl.id}
                    className={cn(
                      'rounded-lg border px-3 py-2 text-left font-mono text-[11px] font-bold uppercase transition-colors',
                      ticketTemplate === tpl.id
                        ? 'border-ink bg-highlight text-ink'
                        : 'border-ink/15 bg-paper text-ink hover:border-ink/40',
                    )}
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="ds-mono mb-2 text-ink-soft">MÀU ĐÈN CHỦ ĐẠO</p>
              <div className="flex flex-wrap gap-2">
                {STAGE_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Chọn màu vé ${hex}`}
                    onClick={() => setTicketAccent(hex)}
                    className={cn(
                      'size-8 rounded-full border-2 transition-transform hover:scale-110',
                      ticketAccent === hex ? 'scale-110 border-ink ring-2 ring-highlight' : 'border-paper',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </Card>
      </aside>
    </div>
  );
}
