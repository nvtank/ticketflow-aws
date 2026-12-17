'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import { QRCodeSVG } from 'qrcode.react';
import JsBarcode from 'jsbarcode';
import { toPng } from 'html-to-image';
import { CalendarPlus, Download, RotateCw, Scissors, Share2, Sparkles, Check } from 'lucide-react';
import { toast } from 'sonner';
import { gsap, Draggable, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { formatCurrency, cn } from '@/lib/utils';
import {
  downloadTicketIcs,
  generateTicketSerial,
  resolveTicketVisuals,
  type ConcertTicketConcert,
  type ConcertTicketSeat,
  type TicketTemplateId,
} from './ticketTemplates';

export interface ConcertTicketProps {
  concert: ConcertTicketConcert;
  seat?: ConcertTicketSeat;
  ticketId?: string;
  orderCode?: string;
  qrValue?: string;
  statusLabel?: string;
  variant?: TicketTemplateId;
  interactive?: boolean;
  tearable?: boolean;
  showActions?: boolean;
  compact?: boolean;
  className?: string;
  onTear?: () => void;
}

export function ConcertTicket({
  concert,
  seat,
  ticketId,
  orderCode,
  qrValue,
  statusLabel = 'HỢP LỆ',
  variant,
  interactive = true,
  tearable = true,
  showActions = false,
  compact = false,
  className,
  onTear,
}: ConcertTicketProps) {
  const uid = useId().replace(/:/g, '');
  const stageRef = useRef<HTMLDivElement>(null);
  const flipCardRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const stubRef = useRef<HTMLDivElement>(null);
  const barcodeRef = useRef<SVGSVGElement>(null);

  const [flipped, setFlipped] = useState(false);
  const [torn, setTorn] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { artworkSrc, fallbackPoster, accent, accentInk, preset } = resolveTicketVisuals(
    concert,
    variant,
  );

  const serial =
    orderCode || generateTicketSerial(concert.id, ticketId, concert.startsAt, seat?.seatCode);
  const qrPayload =
    qrValue || `TIKFLOW|${serial}|${concert.slug ?? 'show'}|${seat?.seatCode ?? 'A17'}`;

  const parsedDate = new Date(concert.startsAt);
  const isValidDate = !Number.isNaN(parsedDate.getTime());
  const dateDisplay = isValidDate
    ? parsedDate.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh',
      })
    : '12.12.2026';
  const timeDisplay = isValidDate
    ? parsedDate.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      })
    : '19:30';

  const sectionLabel = seat?.section || 'VIP FLOOR';
  const seatCode = seat?.seatCode || 'A17';
  const rowLabel = seat?.row || seatCode.replace(/[0-9]/g, '') || 'A';
  const gateLabel = seat?.gate || 'CỔNG 02';
  const tierLabel = seat?.tier || 'EARLY BIRD';
  const priceLabel =
    typeof seat?.priceVnd === 'number' ? formatCurrency(seat.priceVnd) : '1.450.000 ₫';

  // Render real Code-128 SVG barcode via JsBarcode
  useEffect(() => {
    const svg = barcodeRef.current;
    if (!svg) return;
    try {
      JsBarcode(svg, serial.replace(/[^A-Za-z0-9-]/g, '').slice(0, 18) || 'DS-2026-A17', {
        format: 'CODE128',
        displayValue: false,
        margin: 0,
        height: 30,
        width: 1.25,
        background: 'transparent',
        lineColor: '#121110',
      });
    } catch {
      /* Ignore malformed custom serial during live typing */
    }
  }, [serial]);

  // 3D pointer tilt + dynamic shadow offset + conic-gradient hologram angle
  useEffect(() => {
    const host = stageRef.current;
    const card = flipCardRef.current;
    if (!interactive || !host || !card || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const rxTo = gsap.quickTo(host, 'rotateX', { duration: 0.42, ease: 'power3.out' });
    const ryTo = gsap.quickTo(host, 'rotateY', { duration: 0.42, ease: 'power3.out' });

    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const dx = nx - 0.5;
      const dy = ny - 0.5;

      gsap.set(host, { transformPerspective: 1200 });
      rxTo(-dy * 13);
      ryTo(dx * 14);

      const angle = Math.round(Math.atan2(dy, dx) * (180 / Math.PI) + 180);
      host.style.setProperty('--holo-angle', `${angle}deg`);
      host.style.setProperty('--holo-x', `${(nx * 100).toFixed(1)}%`);
      host.style.setProperty('--holo-y', `${(ny * 100).toFixed(1)}%`);
      host.style.setProperty('--shadow-x', `${(-dx * 26).toFixed(1)}px`);
      host.style.setProperty('--shadow-y', `${(18 - dy * 18).toFixed(1)}px`);
    };

    const onLeave = () => {
      gsap.to(host, {
        rotateX: 0,
        rotateY: 0,
        duration: 0.75,
        ease: 'expo.out',
        overwrite: 'auto',
      });
      host.style.setProperty('--shadow-x', '0px');
      host.style.setProperty('--shadow-y', '20px');
    };

    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    return () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
    };
  }, [interactive]);

  // Smooth GSAP flip front <-> back
  useEffect(() => {
    const card = flipCardRef.current;
    if (!card) return;
    if (prefersReducedMotion()) {
      card.style.transform = flipped ? 'rotateY(180deg)' : 'rotateY(0deg)';
      return;
    }
    gsap.to(card, {
      rotateY: flipped ? 180 : 0,
      duration: 0.72,
      ease: 'expo.out',
      overwrite: 'auto',
    });
  }, [flipped]);

  // GSAP Draggable stub tear interaction (pull right >= 68px to detach stub)
  useEffect(() => {
    const stub = stubRef.current;
    if (!interactive || !tearable || torn || flipped || !stub || prefersReducedMotion()) return;
    registerGsapPlugins();

    const instances = Draggable.create(stub, {
      type: 'x,y',
      bounds: { minX: 0, maxX: 140, minY: -20, maxY: 36 },
      dragClickables: false,
      onDrag() {
        const progress = Math.min(1, Math.max(0, this.x / 72));
        gsap.set(stub, { rotation: progress * 7 });
      },
      onRelease() {
        if (this.x >= 68) {
          setTorn(true);
          onTear?.();
          gsap.to(stub, {
            x: 92,
            y: 16,
            rotation: 9,
            duration: 0.4,
            ease: 'expo.out',
          });
          if (stageRef.current) {
            gsap.fromTo(
              stageRef.current,
              { x: -3 },
              { x: 0, duration: 0.25, ease: 'elastic.out(1.2, 0.3)' },
            );
          }
          toast.success('Đã xé cuống vé lưu niệm — hẹn gặp bạn tại cổng check-in!');
        } else {
          gsap.to(stub, {
            x: 0,
            y: 0,
            rotation: 0,
            duration: 0.65,
            ease: 'elastic.out(1, 0.45)',
          });
        }
      },
    });

    return () => {
      instances.forEach((inst) => inst.kill());
    };
  }, [interactive, tearable, torn, flipped, onTear]);

  const handleDownloadPng = async () => {
    const node = exportRef.current;
    if (!node || exporting) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(node, { pixelRatio: 2, cacheBust: true });
      const link = document.createElement('a');
      link.download = `tikflow-${serial.toLowerCase()}.png`;
      link.href = dataUrl;
      link.click();
      toast.success('Đã tải ảnh vé độ phân giải cao (PNG).');
    } catch {
      toast.error('Không thể xuất ảnh PNG trên trình duyệt này.');
    } finally {
      setExporting(false);
    }
  };

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = `Vé concert ${concert.title} · ${dateDisplay} tại ${concert.venueName} — Mã ${serial}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: concert.title, text, url });
        return;
      } catch {
        /* User cancelled */
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success('Đã sao chép thông tin vé để chia sẻ.');
    } catch {
      toast.info(text);
    }
  };

  const resetStub = () => {
    setTorn(false);
    if (stubRef.current) {
      gsap.to(stubRef.current, { x: 0, y: 0, rotation: 0, duration: 0.45, ease: 'expo.out' });
    }
  };

  const isExternal = /^https?:\/\//.test(artworkSrc);
  const isCatalogCover = artworkSrc.startsWith('/catalog/');
  const useFallbackBlur = !isExternal && !concert.coverUrl && Boolean(fallbackPoster.blurDataURL);

  return (
    <div className={cn('w-full', className)}>
      {/* 3D tilt wrapper */}
      <div
        ref={stageRef}
        className="relative mx-auto w-full select-none"
        style={{
          perspective: '1200px',
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          ref={flipCardRef}
          className="relative w-full"
          style={{
            transformStyle: 'preserve-3d',
            filter:
              'drop-shadow(var(--shadow-x, 0px) var(--shadow-y, 20px) 26px rgba(18, 17, 16, 0.16))',
          }}
        >
          {/* ═══════════ FRONT FACE ═══════════ */}
          <div
            ref={exportRef}
            className="relative flex w-full flex-col sm:flex-row"
            style={{ backfaceVisibility: 'hidden' }}
          >
            {/* ── TICKET BODY (~74%) ── */}
            <div
              className={cn(
                'relative flex flex-1 overflow-hidden rounded-t-[16px] border sm:w-[74%] sm:rounded-l-[16px] sm:rounded-tr-none',
                preset.borderStyle === 'dashed' ? 'border-dashed' : 'border-solid',
                compact ? 'min-h-[248px]' : 'min-h-[300px] sm:min-h-[320px]',
              )}
              style={{
                background: preset.paperBg,
                color: preset.inkColor,
                borderColor: preset.fullBleedArtwork
                  ? 'rgba(255,255,255,0.22)'
                  : 'rgba(18,17,16,0.22)',
              }}
            >
              {/* Swiss architectural hairline grid */}
              {preset.swissGrid && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-60"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(18,17,16,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(18,17,16,0.07) 1px, transparent 1px)',
                    backgroundSize: '32px 32px',
                  }}
                />
              )}

              {/* Poster-Cut full bleed artwork background */}
              {preset.fullBleedArtwork && (
                <div className="pointer-events-none absolute inset-0">
                  <Image
                    src={artworkSrc}
                    alt=""
                    fill
                    unoptimized={isExternal}
                    placeholder={useFallbackBlur ? 'blur' : 'empty'}
                    blurDataURL={useFallbackBlur ? fallbackPoster.blurDataURL : undefined}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover object-[50%_25%]"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(105deg, rgba(18,17,16,0.88) 0%, rgba(18,17,16,0.62) 55%, ${accent}55 100%)`,
                    }}
                  />
                </div>
              )}

              {/* Foil hologram conic overlay (shifts angle with pointer) */}
              {preset.showHolo && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-35 mix-blend-color-dodge transition-opacity"
                  style={{
                    background: `conic-gradient(from var(--holo-angle, 45deg) at var(--holo-x, 50%) var(--holo-y, 50%), ${accent}, #E9FF5B, #38BDF8, #C084FC, ${accent})`,
                  }}
                />
              )}

              {/* Left accent stripe */}
              <div
                aria-hidden="true"
                className="relative z-10 w-2 shrink-0"
                style={{ backgroundColor: accent }}
              />

              {/* Body inner grid: portrait artwork + editorial details */}
              <div className="relative z-10 flex flex-1 flex-col justify-between gap-4 p-5 sm:flex-row sm:p-6">
                {!preset.fullBleedArtwork && (
                  <div
                    data-ticket-artwork=""
                    className="relative aspect-[3/4] w-28 shrink-0 overflow-hidden rounded-lg border border-ink/15 bg-paper-3 sm:w-36"
                  >
                    <Image
                      src={artworkSrc}
                      alt={`Poster ${concert.title}`}
                      fill
                      unoptimized={isExternal}
                      placeholder={useFallbackBlur ? 'blur' : 'empty'}
                      blurDataURL={useFallbackBlur ? fallbackPoster.blurDataURL : undefined}
                      sizes="180px"
                      className={cn(
                        isCatalogCover ? 'object-contain bg-ink' : 'object-cover object-[50%_22%]',
                        preset.duotoneArtwork && 'contrast-110 saturate-90',
                      )}
                    />
                    {preset.duotoneArtwork && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 mix-blend-multiply opacity-30"
                        style={{ backgroundColor: accent }}
                      />
                    )}
                    <span
                      className="absolute top-2 left-2 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider uppercase"
                      style={{ backgroundColor: accent, color: accentInk }}
                    >
                      {tierLabel}
                    </span>
                  </div>
                )}

                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="font-mono text-[10px] font-bold tracking-[0.16em] uppercase"
                        style={{ color: preset.fullBleedArtwork ? '#E9FF5B' : accent }}
                      >
                        TICKFLOW / ADMIT ONE
                      </span>
                      <span
                        className="rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.12em] uppercase"
                        style={{
                          borderColor: preset.fullBleedArtwork
                            ? 'rgba(255,255,255,0.3)'
                            : 'rgba(18,17,16,0.2)',
                        }}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <h3
                      className={cn(
                        'mt-2.5 font-display font-semibold tracking-tight leading-[1.06]',
                        compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-[1.85rem]',
                      )}
                    >
                      {concert.title || 'Tên Concert Của Bạn'}
                    </h3>

                    {concert.artist && (
                      <p
                        className="mt-1.5 font-mono text-[11px] font-semibold tracking-[0.12em] uppercase"
                        style={{ color: preset.mutedColor }}
                      >
                        {concert.artist}
                      </p>
                    )}
                  </div>

                  {/* Metadata ticket grid */}
                  <div
                    className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-dashed pt-3 sm:grid-cols-3"
                    style={{
                      borderColor: preset.fullBleedArtwork
                        ? 'rgba(255,255,255,0.25)'
                        : 'rgba(18,17,16,0.18)',
                    }}
                  >
                    <div>
                      <span
                        className="block font-mono text-[9px] tracking-[0.14em] uppercase"
                        style={{ color: preset.mutedColor }}
                      >
                        NGÀY DIỄN
                      </span>
                      <strong className="mt-0.5 block font-mono text-xs font-bold">
                        {dateDisplay}
                      </strong>
                    </div>
                    <div>
                      <span
                        className="block font-mono text-[9px] tracking-[0.14em] uppercase"
                        style={{ color: preset.mutedColor }}
                      >
                        GIỜ MỞ CỬA
                      </span>
                      <strong className="mt-0.5 block font-mono text-xs font-bold">
                        {timeDisplay}
                      </strong>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span
                        className="block font-mono text-[9px] tracking-[0.14em] uppercase"
                        style={{ color: preset.mutedColor }}
                      >
                        GIÁ VÉ
                      </span>
                      <strong className="mt-0.5 block font-mono text-xs font-bold">
                        {priceLabel}
                      </strong>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <span
                        className="block font-mono text-[9px] tracking-[0.14em] uppercase"
                        style={{ color: preset.mutedColor }}
                      >
                        ĐỊA ĐIỂM
                      </span>
                      <strong className="mt-0.5 block truncate text-xs font-semibold">
                        {concert.venueName || 'Nhà Hát Lớn'}
                        {concert.city ? ` · ${concert.city}` : ''}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── TRUE SEE-THROUGH PERFORATION SEAM + TOP/BOTTOM NOTCHES ── */}
            <div
              aria-hidden="true"
              className="relative flex h-6 w-full shrink-0 items-center justify-center sm:h-auto sm:w-5 sm:flex-col"
            >
              {/* Semi-circular notches */}
              <span className="hidden size-5 -translate-y-2.5 rounded-full border border-ink/20 bg-paper sm:block" />
              <div
                className="h-3 w-full sm:h-full sm:w-3"
                style={{
                  backgroundImage:
                    'radial-gradient(circle, rgba(18,17,16,0.28) 2px, transparent 2.3px)',
                  backgroundSize: '12px 12px',
                  backgroundPosition: 'center',
                }}
              />
              <span className="hidden size-5 translate-y-2.5 rounded-full border border-ink/20 bg-paper sm:block" />
            </div>

            {/* ── TEAR-OFF STUB (~26%) ── */}
            <div
              ref={stubRef}
              data-cursor={interactive && tearable && !torn ? 'drag' : undefined}
              data-cursor-label={interactive && tearable && !torn ? 'XÉ CUỐNG' : undefined}
              className={cn(
                'relative flex flex-col justify-between gap-3 rounded-b-[16px] border border-dashed border-ink/25 p-4 text-ink sm:w-[26%] sm:rounded-r-[16px] sm:rounded-bl-none sm:p-5',
                torn && 'ring-2 ring-accent/60',
              )}
              style={{
                background: preset.stubBg,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="block font-mono text-[9px] font-semibold tracking-[0.14em] text-ink-soft uppercase">
                    {sectionLabel}
                  </span>
                  <strong
                    className="mt-0.5 block font-mono text-2xl font-extrabold tracking-tight sm:text-3xl"
                    style={{ color: accent }}
                  >
                    {seatCode}
                  </strong>
                  <span className="block font-mono text-[10px] text-ink-soft">
                    HÀNG {rowLabel} · {gateLabel}
                  </span>
                </div>
                {torn && (
                  <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                    ĐÃ XÉ
                  </span>
                )}
              </div>

              {/* QR + Barcode */}
              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-stretch">
                <div className="inline-flex items-center justify-center rounded-lg border border-ink/15 bg-white p-2">
                  <QRCodeSVG
                    value={qrPayload}
                    size={compact ? 64 : 76}
                    level="M"
                    fgColor="#121110"
                    bgColor="#FFFFFF"
                    role="img"
                    aria-label={`Mã QR vé ${serial}`}
                  />
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <svg
                    ref={barcodeRef}
                    id={`barcode-${uid}`}
                    aria-label={`Mã vạch ${serial}`}
                    className="h-7 w-full"
                  />
                  <span className="mt-1 block truncate text-center font-mono text-[9px] font-semibold tracking-[0.12em] text-ink-soft">
                    {serial}
                  </span>
                </div>
              </div>

              {interactive && tearable && (
                <div className="flex items-center justify-between border-t border-dashed border-ink/15 pt-2 font-mono text-[9px] text-ink-soft">
                  <span className="inline-flex items-center gap-1">
                    <Scissors className="size-3 text-accent" />
                    {torn ? 'Đã tách cuống' : 'Kéo phải để xé'}
                  </span>
                  {torn && (
                    <button
                      type="button"
                      onClick={resetStub}
                      className="font-bold text-accent underline"
                    >
                      Gắn lại
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ═══════════ BACK FACE (Flip 180°) ═══════════ */}
          <div
            className="absolute inset-0 flex flex-col justify-between rounded-[16px] border border-dashed border-ink/25 bg-paper-2 p-5 text-ink sm:p-6"
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
            }}
          >
            <div className="flex items-center justify-between border-b border-dashed border-ink/20 pb-3">
              <div>
                <p className="ds-mono text-accent">MẶT SAU VÉ · THÔNG TIN CHECK-IN</p>
                <p className="mt-0.5 font-display text-lg font-semibold">{concert.title}</p>
              </div>
              <span className="ds-mono text-ink-soft">{serial}</span>
            </div>

            <div className="grid gap-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="space-y-2.5 text-xs leading-relaxed text-ink-soft">
                <p>
                  <strong className="text-ink">Quy định vào cổng:</strong> Xuất trình mã QR này tại{' '}
                  <strong className="text-ink">{gateLabel}</strong> trước giờ diễn 45 phút. Mỗi mã
                  QR chỉ có hiệu lực cho một lượt check-in duy nhất.
                </p>
                {/* Mini seating schematic */}
                <div className="rounded-lg border border-ink/15 bg-paper p-3">
                  <div className="mx-auto mb-2 w-2/3 rounded-b-lg bg-ink py-1 text-center font-mono text-[9px] tracking-[0.2em] text-paper">
                    SÂN KHẤU CHÍNH
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[9px]">
                    <div
                      className="rounded border p-1.5 text-center font-bold"
                      style={{
                        borderColor: accent,
                        backgroundColor: `${accent}20`,
                        color: accent,
                      }}
                    >
                      {sectionLabel} ({seatCode})
                    </div>
                    <div className="rounded border border-ink/15 bg-paper-2 p-1.5 text-center text-ink-soft">
                      GA FLOOR
                    </div>
                    <div className="rounded border border-ink/15 bg-paper-2 p-1.5 text-center text-ink-soft">
                      BALCONY
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center rounded-xl border border-ink/15 bg-white p-3">
                <QRCodeSVG
                  value={qrPayload}
                  size={112}
                  level="M"
                  fgColor="#121110"
                  bgColor="#FFFFFF"
                  role="img"
                  aria-label={`Mã QR check-in ${serial}`}
                />
                <span className="mt-1.5 font-mono text-[9px] font-semibold text-ink-soft">
                  QUÉT TẠI CỔNG
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-dashed border-ink/20 pt-2.5 font-mono text-[10px] text-ink-soft">
              <span>{concert.address || concert.venueName}</span>
              <span className="inline-flex items-center gap-1 text-success">
                <Check className="size-3.5" /> ĐÃ XÁC THỰC TICKFLOW
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Controls bar: Flip / Download PNG / .ics / Share */}
      {(interactive || showActions) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {interactive && (
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ink/20 bg-paper-2 px-3 py-1.5 font-mono text-[11px] font-semibold text-ink uppercase transition-colors hover:bg-highlight"
              >
                <RotateCw className="size-3.5" />
                {flipped ? 'Xem mặt trước' : 'Lật mặt sau'}
              </button>
            )}
            {preset.showHolo && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-ink-soft">
                <Sparkles className="size-3 text-accent" /> Di chuột để thấy ánh foil
              </span>
            )}
          </div>

          {showActions && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPng()}
                disabled={exporting || flipped}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 font-mono text-[11px] font-semibold text-paper uppercase transition-colors hover:bg-accent disabled:opacity-50"
              >
                <Download className="size-3.5" />
                {exporting ? 'Đang xuất…' : 'Tải vé PNG'}
              </button>
              <button
                type="button"
                onClick={() => downloadTicketIcs(concert, seat)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-dashed border-ink/30 bg-paper px-3 py-1.5 font-mono text-[11px] font-semibold text-ink uppercase transition-colors hover:bg-highlight"
              >
                <CalendarPlus className="size-3.5" />
                Thêm lịch (.ics)
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ink/20 bg-paper px-3 py-1.5 font-mono text-[11px] font-semibold text-ink uppercase transition-colors hover:bg-highlight"
              >
                <Share2 className="size-3.5" />
                Chia sẻ
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
