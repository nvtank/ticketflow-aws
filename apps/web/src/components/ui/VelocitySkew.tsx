'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { gsap } from '@/lib/gsap';
import { stageTelemetry } from '@/lib/lenis';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

export function VelocitySkew({
  children,
  className,
  axis = 'y',
  maxDeg = 5,
}: {
  children: ReactNode;
  className?: string;
  axis?: 'x' | 'y';
  maxDeg?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    const prop = axis === 'x' ? 'skewX' : 'skewY';
    const quick = gsap.quickTo(el, prop, { duration: 0.4, ease: 'power3.out' });

    const tick = () => {
      const target = Math.max(-maxDeg, Math.min(maxDeg, stageTelemetry.velocity * 0.14));
      quick(target);
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      gsap.set(el, { clearProps: 'transform' });
    };
  }, [axis, maxDeg]);

  return (
    <div ref={ref} className={cn('will-change-transform', className)}>
      {children}
    </div>
  );
}
