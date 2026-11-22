'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { gsap } from '@/lib/gsap';
import { stageTelemetry, useStageStore } from '@/lib/lenis';

const MARQUEE_ITEMS = [
  'SOOBIN HOÀNG SƠN',
  'INDIE LIVE',
  'VŨ CÁT TƯỜNG',
  'SYMPHONIC STAGE',
  'CHILLIES',
  'HÀ NỘI · SÀI GÒN · ĐÀ NẴNG',
  'HÒA MINZY',
  'DAYLIGHT PASS',
  'MỸ ANH',
  'OFFSET CONCERT TICKET',
];

export function Marquee() {
  const trackRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useStageStore((s) => s.reducedMotion);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || reducedMotion || paused) return;

    let offset = 0;
    let direction = -1;
    const baseSpeed = 0.65;

    const tick = () => {
      const vel = stageTelemetry.velocity;
      if (Math.abs(vel) > 0.35) {
        direction = vel > 0 ? -1 : 1;
      }
      const speed = baseSpeed + Math.min(4.2, Math.abs(vel) * 0.18);
      offset += direction * speed;

      const halfWidth = track.scrollWidth / 2;
      if (halfWidth > 0) {
        if (offset <= -halfWidth) offset += halfWidth;
        if (offset >= 0) offset -= halfWidth;
      }

      const skew = Math.max(-10, Math.min(10, -vel * 0.22));
      track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0) skewX(${skew.toFixed(2)}deg)`;
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      if (track) track.style.transform = 'translate3d(0, 0, 0)';
    };
  }, [reducedMotion, paused]);

  const isRunning = !reducedMotion && !paused;

  return (
    <div
      aria-label="Dải nghệ sĩ và thể loại âm nhạc"
      className="relative z-10 overflow-hidden bg-paper-2 py-5"
    >
      {/* Top perforation tear seam */}
      <div className="ds-perf-rule-h mb-4 opacity-70" aria-hidden="true" />

      <div className="relative flex items-center">
        <div
          ref={trackRef}
          className="flex w-max items-center gap-8 will-change-transform"
        >
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
            <div key={`${item}-${idx}`} className="flex items-center gap-8 whitespace-nowrap">
              <span className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-5xl">
                {item}
              </span>
              <span aria-hidden="true" className="text-2xl text-accent sm:text-3xl">
                ✦
              </span>
            </div>
          ))}
        </div>

        {/* Accessible Pause / Play control required by WCAG 2.2.2 */}
        {!reducedMotion && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="absolute right-4 z-20 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-ink/25 bg-paper/95 px-3 py-1.5 font-mono text-[10px] font-bold tracking-[0.12em] text-ink uppercase shadow-sm backdrop-blur-xs hover:bg-highlight"
          >
            {isRunning ? (
              <>
                <Pause className="size-3" /> Tạm dừng
              </>
            ) : (
              <>
                <Play className="size-3" /> Chạy tiếp
              </>
            )}
          </button>
        )}
      </div>

      {/* Bottom perforation tear seam */}
      <div className="ds-perf-rule-h mt-4 opacity-70" aria-hidden="true" />
    </div>
  );
}
