'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, Box, Layers, Sparkles } from 'lucide-react';
import { STAGE_IMAGES } from '@/lib/images';
import { STAGE_PALETTE } from '@/lib/colors';
import { useStageStore } from '@/lib/lenis';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import {
  TICKET_TEMPLATE_LIST,
  type ConcertTicketConcert,
  type TicketTemplateId,
} from '@/components/ticket/ticketTemplates';
import { Ticket3DView } from '@/three/Ticket3D/Ticket3DView';
import { usePublicNavigation } from '@/components/nav/usePublicNavigation';
import { StageLink } from '@/components/nav/TicketTransition';
import { useSeatPreview } from './seat-preview';
import { cn } from '@/lib/utils';

export function TicketShowcase() {
  const { create } = usePublicNavigation();
  const sectionRef = useRef<HTMLElement>(null);
  const sampleSeat = useSeatPreview((s) => s.zone);
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<TicketTemplateId>('classic-offset');
  const [accent, setAccent] = useState<string>('#FF4A1C');
  const [mode, setMode] = useState<'3d' | 'interactive'>('interactive');
  const [artworkIdx, setArtworkIdx] = useState(0);

  useSectionTheme(sectionRef, {
    code: 'SEC.05',
    label: 'TẤM VÉ',
    navTheme: 'light',
    ribbonMode: 'ticket',
  });

  const artwork = STAGE_IMAGES.ticketShowcase[artworkIdx] ?? STAGE_IMAGES.ticketShowcase[0]!;

  const sampleConcert: ConcertTicketConcert = {
    id: 'ds-showcase-2026',
    slug: 'anh-sang-ban-ngay-ha-noi',
    title: title.trim() || 'Ánh Sáng Ban Ngày Live',
    artist: 'Soobin Hoàng Sơn · Vũ Cát Tường',
    category: 'MUSIC',
    startsAt: '2026-12-12T19:30:00+07:00',
    venueName: 'Cung Điền Kinh Mỹ Đình',
    city: 'Hà Nội',
    address: 'Đường Trần Hữu Dực, Nam Từ Liêm, Hà Nội',
    coverUrl: artwork.src,
    accentColor: accent,
  };

  const handleAccentSelect = (hex: string) => {
    setAccent(hex);
    useStageStore.getState().setAccentColor(hex);
  };

  return (
    <section
      ref={sectionRef}
      id="ticket-showcase"
      className="ds-print-grid relative z-10 overflow-hidden bg-paper py-24 sm:py-32"
    >
      <div className="stage-container">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">SEC.05 · TẤM VÉ CỦA BẠN</p>
            <SplitReveal
              as="h2"
              text="Mỗi Concert, Một Tấm Vé Độc Bản"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl"
            />
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-ink/15 bg-paper-2 p-1">
            <button
              type="button"
              onClick={() => setMode('interactive')}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 font-mono text-[11px] font-semibold uppercase transition-colors',
                mode === 'interactive' ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink',
              )}
            >
              <Layers className="size-3.5" /> Vé tương tác (Xé / Lật)
            </button>
            <button
              type="button"
              onClick={() => setMode('3d')}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 font-mono text-[11px] font-semibold uppercase transition-colors',
                mode === '3d' ? 'bg-ink text-paper' : 'text-ink-soft hover:text-ink',
              )}
            >
              <Box className="size-3.5" /> Bản 3D WebGL
            </button>
          </div>
        </div>

        <div className="stage-grid-12 items-start">
          {/* Left 7 cols: Live 3D WebGL Ticket OR Interactive Tactile ConcertTicket */}
          <div className="col-span-12 lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-semibold">
                Tên concert trên vé mẫu
                <input
                  className="w-full min-w-0 rounded-lg border border-ink/25 bg-paper-2 px-4 py-3 text-base"
                  value={title}
                  maxLength={36}
                  placeholder="Ánh Sáng Ban Ngày Live"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <a href="#seat-views" className="self-end py-3 text-sm underline">
                Đổi ghế {sampleSeat.seatCode}
              </a>
            </div>
            <div className="relative rounded-[20px] border border-dashed border-ink/25 bg-paper-2/70 p-4 sm:p-8">
              <div className="mb-4 flex items-center justify-between font-mono text-[10px] tracking-[0.14em] text-ink-soft uppercase">
                <span>
                  {mode === '3d'
                    ? 'THREE.JS PAPER + FOIL SHADER · KÉO ĐỂ XOAY 360°'
                    : 'DI CHUỘT NGHIÊNG 3D · KÉO CUỐNG PHẢI ĐỂ XÉ · BẤM LẬT MẶT SAU'}
                </span>
                <span className="inline-flex items-center gap-1 text-accent">
                  <Sparkles className="size-3" /> LIVE PREVIEW
                </span>
              </div>

              {mode === '3d' ? (
                <Ticket3DView concert={sampleConcert} seat={sampleSeat} variant={template} />
              ) : (
                <ConcertTicket
                  concert={sampleConcert}
                  seat={sampleSeat}
                  variant={template}
                  interactive
                  tearable
                  showActions
                />
              )}
            </div>
          </div>

          {/* Right 5 cols: Live Template Switcher + Stage Lighting Color Swatches */}
          <div className="col-span-12 space-y-6 lg:col-span-5 lg:pl-3">
            <div className="rounded-[16px] border border-ink/15 bg-paper-2 p-5 sm:p-6">
              <p className="ds-mono text-accent">01 / CHỌN MẪU IN OFFSET</p>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {TICKET_TEMPLATE_LIST.map((preset) => {
                  const active = template === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTemplate(preset.id)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-xl border p-3.5 text-left transition-colors',
                        active
                          ? 'border-ink bg-highlight text-ink'
                          : 'border-ink/15 bg-paper text-ink hover:border-ink/50',
                      )}
                    >
                      <span className="block font-mono text-xs font-bold tracking-[0.08em] uppercase">
                        {preset.name}
                      </span>
                      <span className="mt-1 block text-[11px] leading-snug text-ink-soft">
                        {preset.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[16px] border border-ink/15 bg-paper-2 p-5 sm:p-6">
              <p className="ds-mono text-accent">02 / ĐỔI ĐÈN SÂN KHẤU & MÀU VÉ</p>
              <p className="mt-1.5 text-xs text-ink-soft">
                Chọn màu chủ đạo của concert — toàn bộ ánh sáng website & dải Light Ribbon lập tức
                chuyển tông theo.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {STAGE_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Chọn màu ánh sáng ${hex}`}
                    aria-pressed={accent === hex}
                    onClick={() => handleAccentSelect(hex)}
                    className={cn(
                      'size-10 rounded-full border-2 transition-transform hover:scale-110',
                      accent === hex
                        ? 'scale-110 border-ink ring-2 ring-highlight'
                        : 'border-paper',
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>

              <div className="mt-5 border-t border-dashed border-ink/15 pt-4">
                <p className="ds-mono mb-2.5 text-ink-soft">03 / ĐỔI ARTWORK POSTER</p>
                <div className="flex flex-wrap gap-2">
                  {STAGE_IMAGES.ticketShowcase.map((img, i) => (
                    <button
                      key={img.src}
                      type="button"
                      onClick={() => setArtworkIdx(i)}
                      className={cn(
                        'rounded-lg border px-3 py-1.5 font-mono text-[10px] font-bold uppercase transition-colors',
                        artworkIdx === i
                          ? 'border-ink bg-ink text-paper'
                          : 'border-ink/20 bg-paper text-ink hover:bg-highlight',
                      )}
                    >
                      Poster #{i + 1}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <StageLink
              href={create?.href ?? '/events'}
              data-cursor="buy"
              data-cursor-label={create ? 'TẠO VÉ' : 'TÌM VÉ'}
              className="ds-stub-shape flex w-full items-center justify-between bg-ink px-6 py-4 font-mono text-xs font-bold tracking-[0.12em] text-paper uppercase no-underline transition-colors hover:bg-accent hover:text-white"
            >
              <span>{create ? 'Tạo concert và thiết kế vé riêng' : 'Khám phá concert'}</span>
              <ArrowUpRight className="size-4" />
            </StageLink>
          </div>
        </div>
      </div>
    </section>
  );
}
