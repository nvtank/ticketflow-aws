'use client';

import { useEffect, useRef } from 'react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

export function ScrambleText({
  text,
  className,
  chars = '0123456789ABCDEFGHKLMNPRSTVX/·',
  duration = 0.55,
}: {
  text: string;
  className?: string;
  chars?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.textContent = text;
      return;
    }
    registerGsapPlugins();
    const tween = gsap.to(el, {
      duration,
      scrambleText: {
        text,
        chars,
        revealDelay: 0.08,
        speed: 0.45,
      },
      ease: 'none',
      overwrite: 'auto',
    });
    return () => {
      tween.kill();
    };
  }, [text, chars, duration]);

  return (
    <span ref={ref} className={cn('font-mono', className)}>
      {text}
    </span>
  );
}
