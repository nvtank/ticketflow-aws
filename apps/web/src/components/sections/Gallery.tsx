'use client';

import { useRef, useState, useEffect } from 'react';
import Image from 'next/image';
import { useGSAP } from '@gsap/react';
import { ArrowLeft, ArrowRight, Maximize2, X } from 'lucide-react';
import { gsap } from '@/lib/gsap';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { pauseSmoothScroll, resumeSmoothScroll } from '@/lib/lenis';

const frames = [
  ['spotlight', 'Khi đèn bật sáng'],
  ['guitar', 'Đoạn solo'],
  ['fans', 'Hát cùng nhau'],
  ['confetti', 'Mưa pháo giấy'],
  ['record', 'Giữ một kỷ niệm'],
  ['encore', 'Bài hát cuối'],
] as const;

export function Gallery() {
  const ref = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(1);
  const advance = (step: number) => setIndex((n) => (n + step + frames.length) % frames.length);
  const frame = frames[index]!;
  useSectionTheme(ref, { code: 'SEC.07', label: 'KHOẢNH KHẮC', navTheme: 'dark' });
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.film-strip button', {
          yPercent: 26,
          rotate: 6,
          opacity: 0,
          stagger: 0.08,
          duration: 0.86,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.film-strip', start: 'top 92%', once: true },
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  useEffect(() => {
    const el = dialog.current!;
    return () => {
      if (el.open) resumeSmoothScroll();
    };
  }, []);
  return (
    <section className="memory-roll" id="gallery" ref={ref}>
      <div className="sound-bridge" aria-hidden="true">
        {Array.from({ length: 92 }, (_, i) => (
          <i
            key={i}
            style={{
              height: Math.round(8 + Math.abs(Math.sin(i * 0.22) * Math.cos(i * 0.7)) * 88) + '%',
              animationDelay: i * -0.14 + 's',
            }}
          />
        ))}
      </div>
      <p className="story-kicker">07 &nbsp; / &nbsp; Nhật ký concert</p>
      <div className="film-top">
        <h2 className="story-title">
          Một đêm, <em>nghìn khoảnh khắc.</em>
        </h2>
        <div>
          <button className="story-round" onClick={() => advance(-1)} aria-label="Ảnh trước">
            <ArrowLeft />
          </button>
          <button className="story-round" onClick={() => advance(1)} aria-label="Ảnh sau">
            <ArrowRight />
          </button>
        </div>
      </div>
      <div className="film-strip">
        {frames.map(([src, name], i) => (
          <button
            type="button"
            key={src}
            aria-label={'Phóng to ảnh ' + name}
            data-active={index === i}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') setIndex(i);
            }}
            onFocus={() => setIndex(i)}
            onClick={() => {
              setIndex(i);
              dialog.current?.showModal();
              pauseSmoothScroll();
            }}
            data-cursor="view"
            data-cursor-label="MỞ"
          >
            <Image src={'/stage/' + src + '.webp'} fill unoptimized alt="" />
            <span>0{i + 1}</span>
            <strong>
              {name}
              <Maximize2 size={18} />
            </strong>
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        aria-label="Album concert"
        className="film-view"
        onClose={resumeSmoothScroll}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') advance(1);
          if (e.key === 'ArrowLeft') advance(-1);
        }}
      >
        <button
          aria-label="Đóng ảnh"
          onClick={() => dialog.current?.close()}
          className="story-round"
        >
          <X />
        </button>
        <figure>
          <Image
            key={frame[0]}
            src={'/stage/' + frame[0] + '.webp'}
            alt={frame[1]}
            fill
            unoptimized
          />
        </figure>
        <div>
          <button aria-label="Xem ảnh trước" className="story-round" onClick={() => advance(-1)}>
            <ArrowLeft />
          </button>
          <span aria-live="polite">
            0{index + 1} / 0{frames.length} · {frame[1]}
          </span>
          <button aria-label="Xem ảnh sau" className="story-round" onClick={() => advance(1)}>
            <ArrowRight />
          </button>
        </div>
      </dialog>
    </section>
  );
}
