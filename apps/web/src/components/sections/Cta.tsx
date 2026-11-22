'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { ArrowUpRight, Ticket } from 'lucide-react';
import { STAGE_IMAGES } from '@/lib/images';
import { useMagnetic } from '@/hooks/useMagnetic';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { StageLink } from '@/components/nav/TicketTransition';

export function Cta() {
  const sectionRef = useRef<HTMLElement>(null);
  const magneticBtn = useMagnetic<HTMLAnchorElement>(0.36);
  const banner = STAGE_IMAGES.ctaBanner;

  useSectionTheme(sectionRef, {
    code: 'SEC.09',
    label: 'GIỮ CHỖ',
    navTheme: 'light',
    ribbonMode: 'footer',
  });

  return (
    <section ref={sectionRef} id="cta" className="relative z-10 bg-paper py-20 sm:py-28">
      <div className="stage-container">
        <div className="relative overflow-hidden rounded-[22px] border border-ink/20 bg-ink text-paper">
          {/* Landscape crowd backdrop */}
          <Image
            src={banner.src}
            alt={banner.alt}
            fill
            loading="lazy"
            placeholder="blur"
            blurDataURL={banner.blurDataURL}
            sizes="100vw"
            className="object-cover opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/65 to-ink/40"
          />

          <div className="relative z-10 flex flex-col items-start justify-between gap-8 p-8 sm:p-14 lg:flex-row lg:items-end lg:p-20">
            <div className="max-w-3xl">
              <p className="eyebrow">FINAL CALL · CỬA SÂN KHẤU ĐANG MỞ</p>
              <SplitReveal
                as="h2"
                text="GIỮ CHỖ CỦA BẠN"
                className="mt-4 font-display text-[clamp(2.8rem,8vw,6.8rem)] font-bold leading-[0.94] tracking-tight text-paper"
              />
              <p className="mt-5 max-w-xl text-base leading-relaxed text-paper/80">
                Đừng chỉ xem lại qua màn hình. Chọn ghế ngay hôm nay, in tấm vé offset độc bản và
                bước vào ánh đèn sân khấu.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <StageLink
                ref={magneticBtn}
                href="/events"
                data-cursor="buy"
                data-cursor-label="GIỮ CHỖ"
                className="ds-stub-shape inline-flex min-h-14 items-center gap-3 bg-highlight px-8 font-mono text-xs font-extrabold tracking-[0.14em] text-ink uppercase no-underline transition-colors hover:bg-accent hover:text-white"
              >
                <Ticket className="size-4" />
                Chọn concert ngay
                <ArrowUpRight className="size-4" />
              </StageLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
