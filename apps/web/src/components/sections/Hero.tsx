'use client';

import { useRef } from 'react';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap } from '@/lib/gsap';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { scrollToTarget } from '@/lib/lenis';
import { StageLink } from '@/components/nav/TicketTransition';
import { usePass } from './pass-state';
import styles from './hero.module.css';

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const flip = usePass((s) => s.flip);
  useSectionTheme(ref, { code: 'SEC.01', label: 'MỞ MÀN', navTheme: 'light', ribbonMode: 'hero' });
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-intro]', {
          opacity: 0,
          yPercent: 28,
          duration: 0.85,
          stagger: 0.075,
          ease: 'expo.out',
          clearProps: 'transform,opacity',
        });
        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: ref.current, start: 'top top', end: 'bottom 27%', scrub: true },
        });
        tl.to('[data-word="first"]', { xPercent: -44, rotate: -7 }, 0)
          .to('[data-word="last"]', { xPercent: 60, rotate: 8 }, 0)
          .to('[data-lyric]', { scale: 0.82, yPercent: -25, opacity: 0 }, 0);
      });
      return () => media.revert();
    },
    { scope: ref },
  );
  return (
    <section id="hero" ref={ref} className={styles.hero} aria-label="Sân khấu TickFlow">
      <h1 aria-label="Chạm vào âm nhạc.">
        <span className={styles.line}>
          <span data-word="first">
            <span data-intro="">Chạm</span>
          </span>{' '}
          <button
            id="pass-origin"
            type="button"
            className={styles.slot}
            aria-label="Lật vé 3D"
            title="Lật vé 3D"
            data-cursor="view"
            data-cursor-label="LẬT"
            onClick={flip}
          />
          <span data-word="last">
            <span data-intro="">vào</span>
          </span>
        </span>
        <em data-lyric="">
          <span data-intro="">
            âm nhạc<span>.</span>
          </span>
        </em>
      </h1>
      <div className={styles.actions} data-intro="">
        <StageLink href="/events" className="story-button">
          Khám phá concert <ArrowUpRight />
        </StageLink>
        <button onClick={() => scrollToTarget('#box-office')}>
          Lịch diễn <ArrowDown size={17} />
        </button>
      </div>
      <div className={styles.bottom}>
        <button onClick={() => scrollToTarget('#featured-concerts', 0)}>
          <ArrowDown size={16} />
          Cuộn để bắt đầu
        </button>
        <span>01 / 09</span>
      </div>
    </section>
  );
}
