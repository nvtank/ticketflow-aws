'use client';

import { useRef } from 'react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

export function PerforationDivider({
  label,
  code,
  className,
}: {
  label?: string;
  code?: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!wrapRef.current || !progressRef.current || prefersReducedMotion()) return;
      registerGsapPlugins();
      gsap.fromTo(
        progressRef.current,
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: wrapRef.current,
            start: 'top 92%',
            end: 'top 35%',
            scrub: 0.4,
          },
        },
      );
    },
    { scope: wrapRef },
  );

  return (
    <div
      ref={wrapRef}
      aria-hidden={!label}
      className={cn('relative mx-auto w-full overflow-hidden select-none py-4', className)}
    >
      <div className="stage-container relative flex min-w-0 items-center gap-2 sm:gap-4">
        <span className="size-3 shrink-0 rounded-full border border-ink/25 bg-paper" />
        {code && <span className="ds-mono shrink-0 text-accent">{code}</span>}
        <div className="relative h-3 min-w-3 flex-1 overflow-hidden">
          <div className="ds-perf-rule-h opacity-55" />
          <div
            ref={progressRef}
            className="pointer-events-none absolute inset-y-0 left-0 w-full origin-left"
            style={{
              backgroundImage:
                'radial-gradient(circle, var(--accent) 1.8px, transparent 2px)',
              backgroundSize: '14px 10px',
              backgroundRepeat: 'repeat-x',
              backgroundPosition: 'center',
            }}
          />
        </div>
        {label && (
          <span className="ds-mono min-w-0 truncate text-ink-soft sm:shrink-0">{label}</span>
        )}
        <span className="size-3 shrink-0 rounded-full border border-ink/25 bg-paper" />
      </div>
    </div>
  );
}
