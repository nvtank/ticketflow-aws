'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowUpRight, AudioLines, Shuffle } from 'lucide-react';
import { StageLink } from '@/components/nav/TicketTransition';
import { scrollToTarget } from '@/lib/lenis';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import styles from './hero.module.css';

const editions = [
  { color: '#ff6334', name: 'Cam', image: 'headliner' },
  { color: '#bba4ff', name: 'Tím', image: 'lights' },
  { color: '#d0ef70', name: 'Xanh', image: 'band' },
];
function ConcertPass({ edition }: { edition: number }) {
  const slot = useRef<HTMLDivElement>(null);
  const pass = useRef<HTMLAnchorElement>(null);

  useLayoutEffect(() => {
    const anchor = slot.current!;
    const ticket = pass.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let left = 0,
      top = 0,
      width = 0,
      height = 0,
      distance = 0,
      endScale = 1,
      maxScroll = 0;
    function draw() {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      const t = Math.min(1, y / distance);
      const p = reduced.matches ? Number(t > 0.55) : t * t * (3 - 2 * t);
      const scale = 1 + (endScale - 1) * p;
      const mobile = window.innerWidth < 700;
      const margin = mobile ? 14 : 30;
      // Follow the page down the right edge after leaving the opening composition.
      const progress = Math.min(1, Math.max(0, y - distance) / maxScroll);
      const right = window.innerWidth - margin - width * endScale;
      const bottom =
        window.innerHeight - margin - height * endScale - (1 - progress) * (mobile ? 28 : 80);
      const x = left + (right - left) * p;
      const dy =
        top +
        (bottom - top) * p -
        (reduced.matches ? 0 : Math.sin(t * Math.PI) * Math.min(84, top * 0.22));
      ticket.style.transform = `translate3d(${x}px,${dy}px,0) scale(${scale})`;
      ticket.style.setProperty(
        '--angle',
        `${-5 + p * 5 + (reduced.matches ? 0 : Math.sin(t * Math.PI) * 10)}deg`,
      );
      ticket.dataset.small = String(p > 0.78);
    }
    function measure() {
      const rect = anchor.getBoundingClientRect();
      left = rect.left;
      top = rect.top + window.scrollY;
      width = rect.width;
      height = rect.height;
      distance = Math.max(1, Math.min(top, window.innerHeight * 0.68));
      endScale = Math.min(1, (window.innerWidth < 700 ? 129 : 152) / width);
      maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight - distance,
      );
      ticket.style.width = width + 'px';
      ticket.style.position = 'fixed';
      if (frame) cancelAnimationFrame(frame);
      draw();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    observer.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    reduced.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
      reduced.removeEventListener('change', measure);
    };
  }, []);

  return (
    <div ref={slot} className={styles.slot}>
      <StageLink
        ref={pass}
        href="/events"
        className={styles.pass}
        aria-label="Khám phá concert và tìm vé"
      >
        <span
          className={styles.ticket}
          style={{ backgroundColor: editions[edition]!.color }}
          aria-hidden="true"
        >
          <span className={styles.art}>
            <Image
              src={`/stage/${editions[(edition + 2) % editions.length]!.image}.webp`}
              alt=""
              fill
              unoptimized
              priority
              draggable={false}
            />
          </span>
          <span className={styles.details}>
            <span className={styles.serial}>
              <AudioLines /> TICKFLOW LIVE
            </span>
            <strong>
              Khám phá
              <br />
              concert
            </strong>
            <span className={styles.serial}>ADMIT ONE / Nº 000{edition + 1}</span>
          </span>
          <span className={styles.mini}>Tìm vé</span>
          <span className={styles.arrow}>
            <ArrowUpRight strokeWidth={2} />
          </span>
          <span className={styles.stub}>
            <span />
          </span>
        </span>
      </StageLink>
    </div>
  );
}

export function Hero() {
  const [edition, setEdition] = useState(0);
  const theme = editions[edition]!;
  const section = useRef<HTMLElement>(null);
  useSectionTheme(section, { code: '01', label: 'LIVE', navTheme: 'light', ribbonMode: 'hero' });
  return (
    <section id="hero" ref={section} className={styles.hero} aria-label="Sân khấu TickFlow">
      <h1>
        Chạm{' '}
        <button
          type="button"
          className={styles.photo}
          aria-label={`Đổi mẫu vé, hiện tại màu ${theme.name}`}
          title="Đổi mẫu vé"
          onClick={() => setEdition((n) => (n + 1) % editions.length)}
        >
          <Image
            key={theme.image}
            src={`/stage/${theme.image}.webp`}
            alt=""
            fill
            unoptimized
            priority
          />
          <Shuffle aria-hidden />{' '}
        </button>{' '}
        vào
        <br />
        âm nhạc
        <span className={styles.dot} style={{ color: theme.color }}>
          .
        </span>
      </h1>
      <ConcertPass edition={edition} />
      <button className={styles.scroll} onClick={() => scrollToTarget('#box-office')}>
        Lịch diễn <ArrowDown size={16} />
      </button>
    </section>
  );
}
