'use client';

import { useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion } from '@/lib/motion';
import { ConcertTicket, type ConcertTicketProps } from './ConcertTicket';
import { resolveTicketVisuals } from './ticketTemplates';

/**
 * Celebratory "Ticket Printer" moment for payment confirmation:
 * Slides the newly issued concert ticket out of a physical printer slot with a scanline,
 * slams down a crisp "PAID" ink stamp with tactile shake, and floats restrained paper confetti.
 */
export function TicketPrinter(props: ConcertTicketProps) {
  const scopeRef = useRef<HTMLDivElement>(null);
  const ticketWrapRef = useRef<HTMLDivElement>(null);
  const scanlineRef = useRef<HTMLDivElement>(null);
  const stampRef = useRef<HTMLDivElement>(null);
  const confettiRef = useRef<HTMLDivElement>(null);
  const [printed, setPrinted] = useState(false);

  const { accent } = resolveTicketVisuals(props.concert, props.variant);

  useGSAP(
    () => {
      registerGsapPlugins();
      if (prefersReducedMotion()) {
        setPrinted(true);
        return;
      }

      const tl = gsap.timeline({
        onComplete: () => setPrinted(true),
      });

      // 1. Ticket feeds down incrementally out of the paper printer slot
      tl.fromTo(
        ticketWrapRef.current,
        { yPercent: -102, opacity: 0.9 },
        {
          yPercent: 0,
          opacity: 1,
          duration: dur.lg,
          ease: 'steps(18)',
        },
      )
        // 2. Luminous scanline sweeps along the slot mouth during print feed
        .fromTo(
          scanlineRef.current,
          { opacity: 0.9, scaleX: 0.2 },
          { opacity: 0, scaleX: 1, duration: dur.lg, ease: 'power1.inOut' },
          0,
        )
        // 3. Official PAID rubber stamp slams onto the ticket with subtle micro-shake
        .fromTo(
          stampRef.current,
          { scale: 2.3, opacity: 0, rotation: -24 },
          {
            scale: 1,
            opacity: 1,
            rotation: -11,
            duration: 0.34,
            ease: 'power4.in',
          },
          '-=0.15',
        )
        .fromTo(
          scopeRef.current,
          { x: -3, y: 2 },
          { x: 0, y: 0, duration: 0.28, ease: 'elastic.out(1.3, 0.35)' },
          '-=0.04',
        );

      // 4. Restrained archival paper confetti pieces drifting down in concert colors
      if (confettiRef.current) {
        const pieces = confettiRef.current.querySelectorAll('[data-confetti]');
        tl.fromTo(
          pieces,
          { y: -30, opacity: 0, scale: 0.6 },
          {
            y: () => gsap.utils.random(90, 220),
            x: () => gsap.utils.random(-140, 140),
            rotation: () => gsap.utils.random(-220, 220),
            opacity: 1,
            scale: 1,
            duration: 1.25,
            stagger: 0.025,
            ease: ease.out,
          },
          '-=0.2',
        ).to(pieces, { opacity: 0, duration: 0.55 }, '-=0.35');
      }
    },
    { scope: scopeRef },
  );

  const confettiColors = [accent, '#E9FF5B', '#121110', '#2F45FF'];

  return (
    <div ref={scopeRef} className="relative mx-auto w-full max-w-3xl">
      {/* Printer feed slot mouth */}
      <div className="relative z-20 mx-auto w-[96%] rounded-t-2xl border border-ink/25 bg-ink px-5 py-3 text-paper shadow-md">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.16em] uppercase">
          <span className="inline-flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: printed ? '#4ADE80' : '#E9FF5B' }}
            />
            {printed ? 'MÁY IN VÉ TICKFLOW · HOÀN TẤT' : 'ĐANG IN TẤM VÉ ĐỘC BẢN…'}
          </span>
          <span className="opacity-70">OFFSET 300 DPI</span>
        </div>
        <div className="mt-2.5 h-2 rounded-full bg-black/75 shadow-inner" />
        <div
          ref={scanlineRef}
          aria-hidden="true"
          className="pointer-events-none absolute right-5 bottom-2 left-5 h-0.5 origin-center rounded-full opacity-0"
          style={{ backgroundColor: accent, boxShadow: `0 0 12px ${accent}` }}
        />
      </div>

      {/* Masked paper chute */}
      <div className="relative overflow-hidden pt-4 pb-8">
        <div ref={ticketWrapRef} className="relative">
          <ConcertTicket {...props} showActions interactive />

          {/* Official rubber ink PAID stamp */}
          <div
            ref={stampRef}
            aria-label="Đã thanh toán"
            className="pointer-events-none absolute top-4 right-6 z-30 flex size-20 -rotate-12 flex-col items-center justify-center rounded-full border-[3px] border-double font-mono font-extrabold tracking-[0.14em] uppercase sm:size-24"
            style={{
              borderColor: accent,
              color: accent,
              backgroundColor: 'rgba(245, 241, 234, 0.88)',
            }}
          >
            <span className="text-sm sm:text-base">PAID</span>
            <span className="text-[8px] opacity-80">TICKFLOW</span>
          </div>
        </div>

        {/* Subtle concert-colored paper confetti */}
        <div
          ref={confettiRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center overflow-visible"
        >
          {Array.from({ length: 22 }, (_, i) => (
            <span
              key={i}
              data-confetti
              className="absolute block opacity-0"
              style={{
                width: i % 3 === 0 ? 10 : 7,
                height: i % 2 === 0 ? 5 : 10,
                borderRadius: 1,
                backgroundColor: confettiColors[i % confettiColors.length],
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
