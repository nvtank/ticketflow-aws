'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap } from '@/lib/gsap';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { StageLink } from '@/components/nav/TicketTransition';
import { useSeatPreview } from './seat-preview';
import { usePass } from './pass-state';

export function Cta({ showPass = false }: { showPass?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const seat = useSeatPreview((s) => s.zone);
  const flip = usePass((s) => s.flip);
  useSectionTheme(ref, {
    code: 'SEC.09',
    label: 'GIỮ CHỖ',
    navTheme: 'dark',
    ribbonMode: 'footer',
  });
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.finale-scene',
          { scale: 1.32, yPercent: -9 },
          {
            scale: 1.03,
            yPercent: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: ref.current,
              start: 'top bottom',
              end: 'bottom bottom',
              scrub: true,
            },
          },
        );
        gsap.from('.finale h2>*', {
          opacity: 0,
          y: 60,
          rotateX: -38,
          transformOrigin: 'bottom',
          duration: 0.9,
          stagger: 0.14,
          ease: 'power3.out',
          scrollTrigger: { trigger: ref.current, start: 'top 75%', once: true },
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <section id="cta" className="finale" ref={ref}>
      <div className="finale-scene">
        <Image fill unoptimized src="/stage/floor.webp" alt="" />
      </div>
      <div>
        <p className="story-kicker">09 &nbsp; / &nbsp; Mở cửa đón bạn</p>
        <h2 className="story-title">
          <span>Hẹn gặp</span>{' '}
          <em>
            ở hàng ghế <br />
            khán giả.
          </em>
        </h2>
        <StageLink className="story-button" href="/events">
          Chọn concert ngay <ArrowUpRight />
        </StageLink>
      </div>
      {showPass && (
        <button
          className="finale-flip"
          onClick={flip}
          data-cursor="view"
          data-cursor-label="LẬT"
          aria-label="Lật vé kỷ niệm"
        >
          <span>
            Vé mẫu &nbsp; / &nbsp; {seat.section} · {seat.seatCode}
          </span>
        </button>
      )}
    </section>
  );
}
