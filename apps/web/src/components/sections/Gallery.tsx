'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { X, Expand } from 'lucide-react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion } from '@/lib/motion';
import { STAGE_IMAGES, type ImageManifestEntry } from '@/lib/images';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { pauseSmoothScroll, resumeSmoothScroll } from '@/lib/lenis';
import { cn } from '@/lib/utils';

export function Gallery() {
  const sectionRef = useRef<HTMLElement>(null);
  const lightboxImgRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<{
    entry: ImageManifestEntry;
    rect: DOMRect;
    index: number;
  } | null>(null);

  useSectionTheme(sectionRef, {
    code: 'SEC.07',
    label: 'KHOẢNH KHẮC',
    navTheme: 'light',
  });

  useEffect(() => {
    if (!active) {
      resumeSmoothScroll();
      return;
    }
    pauseSmoothScroll();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKey);

    // Animate lightbox frame smoothly from the clicked tile's bounding rect (Flip-style FLIP)
    const node = lightboxImgRef.current;
    if (node && !prefersReducedMotion()) {
      registerGsapPlugins();
      const target = node.getBoundingClientRect();
      const dx = active.rect.left + active.rect.width / 2 - (target.left + target.width / 2);
      const dy = active.rect.top + active.rect.height / 2 - (target.top + target.height / 2);
      const sx = Math.max(0.2, active.rect.width / Math.max(1, target.width));
      const sy = Math.max(0.2, active.rect.height / Math.max(1, target.height));
      gsap.fromTo(
        node,
        { x: dx, y: dy, scaleX: sx, scaleY: sy, opacity: 0.7 },
        {
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          duration: dur.sm,
          ease: ease.out,
          clearProps: 'transform',
        },
      );
    }

    return () => {
      window.removeEventListener('keydown', onKey);
      resumeSmoothScroll();
    };
  }, [active]);

  const tiles = STAGE_IMAGES.galleryMasonry;

  return (
    <section
      ref={sectionRef}
      id="gallery"
      className="ds-defer-section relative z-10 bg-paper py-24 sm:py-32"
    >
      <div className="stage-container">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow">SEC.07 · BỘ SƯU TẬP KHOẢNH KHẮC</p>
            <SplitReveal
              as="h2"
              text="Ánh Đèn, Pháo Giấy Và Những Cánh Tay Giơ Cao"
              className="mt-3 font-display text-4xl font-semibold tracking-tight text-ink sm:text-6xl"
            />
          </div>
          <span className="ds-mono text-ink-soft">
            BẤM VÀO TỪNG KHUNG HÌNH ĐỂ MỞ PHÓNG LỚN
          </span>
        </div>

        {/* Mixed-orientation rhythmic masonry respecting each photo's true aspect ratio */}
        <div className="columns-1 gap-5 space-y-5 sm:columns-2 lg:columns-3">
          {tiles.map((img, idx) => (
            <button
              key={img.src}
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setActive({ entry: img, rect, index: idx });
              }}
              data-cursor="view"
              data-cursor-label="PHÓNG"
              data-cursor-image
              className="group relative block w-full break-inside-avoid overflow-hidden rounded-[14px] border border-ink/15 bg-paper-2 p-2.5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-dashed hover:border-accent hover:shadow-[0_22px_48px_-22px_rgba(18,17,16,0.28)]"
            >
              <div
                className={cn(
                  'relative w-full overflow-hidden rounded-[10px] bg-paper-3',
                  img.orientation === 'portrait'
                    ? 'aspect-[3/4]'
                    : img.orientation === 'square'
                      ? 'aspect-square'
                      : 'aspect-[3/2]',
                )}
              >
                <Image
                  src={img.src}
                  alt={img.alt}
                  fill
                  loading="lazy"
                  placeholder="blur"
                  blurDataURL={img.blurDataURL}
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover transition-transform duration-700 motion-safe:group-hover:scale-105"
                />
                <span className="absolute right-3 bottom-3 inline-flex size-8 items-center justify-center rounded-full bg-paper/90 text-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <Expand className="size-3.5" />
                </span>
              </div>

              {/* Polaroid / ticket stub caption strip */}
              <div className="mt-2.5 flex items-center justify-between gap-2 px-1">
                <span className="ds-mono text-ink-soft">
                  ROLL #{String(idx + 1).padStart(2, '0')} · {img.orientation.toUpperCase()}
                </span>
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: img.accentColor }}
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Accessible Flip Lightbox */}
      {active && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng lớn"
          onClick={() => setActive(null)}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-ink/85 p-4 backdrop-blur-md sm:p-8"
        >
          <div
            ref={lightboxImgRef}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90dvh] w-full max-w-4xl overflow-hidden rounded-2xl border border-paper/20 bg-paper p-3 shadow-2xl sm:p-4"
          >
            <button
              type="button"
              onClick={() => setActive(null)}
              aria-label="Đóng ảnh phóng lớn"
              className="absolute top-5 right-5 z-20 inline-flex size-10 items-center justify-center rounded-full bg-ink text-paper transition-colors hover:bg-accent"
            >
              <X className="size-5" />
            </button>

            <div className="relative max-h-[75dvh] w-full overflow-hidden rounded-xl bg-ink">
              <Image
                src={active.entry.src}
                alt={active.entry.alt}
                width={active.entry.width}
                height={active.entry.height}
                sizes="90vw"
                className="mx-auto max-h-[75dvh] w-auto object-contain"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2">
              <p className="text-sm font-medium text-ink">{active.entry.alt}</p>
              <span className="ds-mono text-ink-soft">
                FRAME #{String(active.index + 1).padStart(2, '0')} · {active.entry.width}×
                {active.entry.height}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
