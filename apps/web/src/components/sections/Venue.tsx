'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { ArrowDownRight } from 'lucide-react';
import { gsap } from '@/lib/gsap';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { scrollToTarget } from '@/lib/lenis';

const cues = [
  { image: 'band', name: 'Trước giờ diễn', title: 'Tắt đèn.' },
  { image: 'laser', name: 'Mở màn', title: 'Lên đèn.' },
  { image: 'balcony', name: 'Cao trào', title: 'Vỡ òa.' },
];

export function Venue() {
  const ref = useRef<HTMLElement>(null);
  const [cue, setCue] = useState(1);
  useSectionTheme(ref, { code: 'SEC.04', label: 'SÂN KHẤU', navTheme: 'dark', ribbonMode: 'wave' });
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        '(min-width: 960px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)',
        () => {
          const stage = ref.current!;
          const screen = stage.querySelector<HTMLElement>('.stage-scene')!;
          const seats = document.querySelector<HTMLElement>('#seat-views')!;
          const frame = seats.querySelector('figure')!;
          // Let the same full-bleed projection travel into the selected seat's viewfinder.
          const aperture = () => {
            const r = frame.getBoundingClientRect(),
              bounds = seats.getBoundingClientRect();
            return (
              'inset(' +
              (r.top - bounds.top) +
              'px ' +
              (innerWidth - r.right) +
              'px ' +
              Math.max(0, stage.offsetHeight - r.bottom + bounds.top) +
              'px ' +
              r.left +
              'px round 20px)'
            );
          };
          const projection = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              trigger: stage,
              start: 'top top',
              end: 'bottom top',
              scrub: true,
              invalidateOnRefresh: true,
            },
          });
          projection
            .fromTo(
              screen,
              { clipPath: 'inset(0px 0px 0px 0px round 0px)', y: 0 },
              { clipPath: aperture, y: () => stage.offsetHeight, duration: 1 },
              0,
            )
            .to(screen, { opacity: 0, duration: 0.28 }, 0.72)
            .fromTo(frame, { opacity: 0 }, { opacity: 1, duration: 0.36 }, 0.59)
            .fromTo(
              seats.querySelector('h2'),
              { xPercent: -14 },
              { xPercent: 0, duration: 0.54 },
              0.27,
            );
          gsap.fromTo(
            stage,
            { '--reveal': '40%' },
            {
              '--reveal': '0%',
              ease: 'none',
              scrollTrigger: { trigger: stage, start: 'top bottom', end: 'top top', scrub: true },
            },
          );
        },
      );
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <section ref={ref} id="venue" className="stage-night">
      <div
        className="stage-screen"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--spot-x', e.clientX - r.left + 'px');
          e.currentTarget.style.setProperty('--spot-y', e.clientY - r.top + 'px');
        }}
      >
        <div className="stage-scene">
          {cues.map(({ image }, i) => (
            <Image
              key={image}
              fill
              unoptimized
              src={'/stage/' + image + '.webp'}
              alt=""
              data-lit={i === cue}
            />
          ))}
        </div>
        <div className="stage-caption">
          <p className="story-kicker">04 &nbsp; / &nbsp; Trong khán phòng</p>
          <h2 key={cue}>{cues[cue]!.title}</h2>
          <button className="story-link" onClick={() => scrollToTarget('#seat-views', 0)}>
            Thử góc nhìn từ ghế <ArrowDownRight />
          </button>
        </div>
        <div role="group" aria-label="Đổi ánh sáng sân khấu" className="light-desk">
          {cues.map(({ name }, i) => (
            <button
              key={name}
              onClick={() => setCue(i)}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setCue(i);
              }}
              onFocus={() => setCue(i)}
              aria-pressed={i === cue}
            >
              <span>0{i + 1}</span>
              {name}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
