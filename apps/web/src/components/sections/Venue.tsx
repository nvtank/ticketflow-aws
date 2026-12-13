'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { STAGE_IMAGES } from '@/lib/images';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { SplitReveal } from '@/components/ui/SplitReveal';
import { ImageReveal } from '@/components/ui/ImageReveal';

const VENUE_STATS = [
  { target: 42000, suffix: '+', label: 'Khán giả có mặt' },
  { target: 128, suffix: '+', label: 'Đêm diễn bán vé' },
  { target: 14, suffix: '', label: 'Thành phố kết nối' },
  { target: 99, suffix: '.8%', label: 'Check-in dưới 1 giây' },
];

export function Venue() {
  const sectionRef = useRef<HTMLElement>(null);

  useSectionTheme(sectionRef, {
    code: 'SEC.04',
    label: 'KHÔNG GIAN',
    navTheme: 'dark',
    ribbonMode: 'wave',
  });

  useGSAP(
    () => {
      const root = sectionRef.current;
      if (!root || prefersReducedMotion()) return;
      registerGsapPlugins();

      // Multi-layer parallax drift on landscape stage photographs
      root.querySelectorAll<HTMLElement>('[data-parallax-speed]').forEach((el) => {
        const speed = Number(el.dataset.parallaxSpeed ?? '0.2');
        gsap.to(el, {
          yPercent: -speed * 38,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.5,
          },
        });
      });

      // Count-up stat numbers on viewport entry
      root.querySelectorAll<HTMLElement>('[data-stat-target]').forEach((el) => {
        const target = Number(el.dataset.statTarget ?? '0');
        const suffix = el.dataset.statSuffix ?? '';
        const counter = { value: 0 };
        gsap.to(counter, {
          value: target,
          duration: 1.5,
          ease: 'expo.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            once: true,
          },
          onUpdate: () => {
            el.textContent = `${Math.round(counter.value).toLocaleString('vi-VN')}${suffix}`;
          },
        });
      });
    },
    { scope: sectionRef },
  );

  const [mainArena, indoorBowl, crowdHands, stageLine] = STAGE_IMAGES.venueLandscapes;

  return (
    <section
      ref={sectionRef}
      id="venue"
      className="relative z-10 overflow-hidden bg-ink py-24 text-paper sm:py-32"
    >
      <div className="stage-container">
        <div className="mb-14 grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <p className="eyebrow">SEC.04 · TRẢI NGHIỆM KHÔNG GIAN</p>
            <SplitReveal
              as="h2"
              text="Từ Khán Đài Rộng Lớn Đến Từng Ghế Ngồi Sắc Nét"
              className="mt-4 font-display text-4xl font-semibold tracking-tight text-paper sm:text-6xl"
            />
          </div>
          <p className="text-sm leading-relaxed text-paper/75 lg:col-span-4">
            Mỗi địa điểm hòa nhạc là một bản giao hưởng ánh sáng và âm thanh. TickFlow đưa không khí
            đêm diễn đến gần ngay từ lúc bạn chọn vị trí trên sơ đồ ghế.
          </p>
        </div>

        {/* Full-bleed center curtain landscape reveal */}
        {mainArena && (
          <div className="relative overflow-hidden rounded-[20px] border border-paper/15">
            <ImageReveal
              src={mainArena.src}
              alt={mainArena.alt}
              width={mainArena.width}
              height={mainArena.height}
              blurDataURL={mainArena.blurDataURL}
              curtain="center"
              sizes="100vw"
              className="aspect-[16/9] w-full sm:aspect-[21/10]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent" />
            <div className="absolute right-6 bottom-6 left-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="ds-mono text-highlight">STADIUM & ARENA ARCHITECTURE</span>
                <p className="mt-1 font-display text-2xl font-semibold text-paper sm:text-3xl">
                  Không gian sống động — nhìn rõ góc nhìn từ từng khu ghế
                </p>
              </div>
              <span className="rounded-full border border-paper/30 bg-ink/60 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] uppercase backdrop-blur-xs">
                LIVE SEATING ENGINE
              </span>
            </div>
          </div>
        )}

        {/* Asymmetric multi-layer parallax landscape collage with woven editorial copy */}
        <div className="stage-grid-12 mt-12 items-center">
          {indoorBowl && (
            <div
              data-parallax-speed="0.22"
              className="col-span-12 overflow-hidden rounded-[16px] border border-paper/15 md:col-span-7"
            >
              <div data-cursor-image className="relative aspect-[3/2] w-full">
                <Image
                  src={indoorBowl.src}
                  alt={indoorBowl.alt}
                  fill
                  loading="lazy"
                  placeholder="blur"
                  blurDataURL={indoorBowl.blurDataURL}
                  sizes="(max-width: 768px) 100vw, 58vw"
                  className="object-cover"
                />
              </div>
            </div>
          )}

          <div className="col-span-12 space-y-6 md:col-span-5 md:pl-4">
            <p className="font-display text-2xl leading-snug font-medium text-paper sm:text-3xl">
              &ldquo;Âm nhạc xứng đáng có một sân khấu sáng rõ — nơi từng tấm vé trở thành vật phẩm
              nghệ thuật chứ không chỉ là dòng mã vạch khô khan.&rdquo;
            </p>
            {crowdHands && (
              <div
                data-parallax-speed="0.38"
                className="overflow-hidden rounded-[14px] border border-paper/15"
              >
                <div data-cursor-image className="relative aspect-[3/2] w-full">
                  <Image
                    src={crowdHands.src}
                    alt={crowdHands.alt}
                    fill
                    loading="lazy"
                    placeholder="blur"
                    blurDataURL={crowdHands.blurDataURL}
                    sizes="(max-width: 768px) 100vw, 40vw"
                    className="object-cover"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Secondary panoramic strip + live counting numbers */}
        <div className="mt-16 grid gap-8 border-t border-dashed border-paper/20 pt-12 lg:grid-cols-12 lg:items-center">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 lg:col-span-8">
            {VENUE_STATS.map((stat) => (
              <div key={stat.label} className="border-l border-dashed border-paper/25 pl-4">
                <strong
                  data-stat-target={stat.target}
                  data-stat-suffix={stat.suffix}
                  className="block font-display text-3xl font-bold text-highlight sm:text-5xl"
                >
                  {stat.target.toLocaleString('vi-VN')}
                  {stat.suffix}
                </strong>
                <span className="mt-2 block font-mono text-[11px] tracking-[0.12em] text-paper/75 uppercase">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>

          {stageLine && (
            <div className="overflow-hidden rounded-xl border border-paper/20 lg:col-span-4">
              <div className="relative aspect-[3/2] w-full">
                <Image
                  src={stageLine.src}
                  alt={stageLine.alt}
                  fill
                  loading="lazy"
                  placeholder="blur"
                  blurDataURL={stageLine.blurDataURL}
                  sizes="(max-width: 1024px) 100vw, 33vw"
                  className="object-cover"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
