'use client';

import { useRef, type ElementType } from 'react';
import { useGSAP } from '@gsap/react';
import { gsap, SplitText, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion, stagger } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface SplitRevealProps {
  text: string;
  as?: ElementType;
  mode?: 'words' | 'chars' | 'lines';
  className?: string;
  immediate?: boolean;
  delay?: number;
}

/**
 * Splits Vietnamese text safely in NFC form while preserving full diacritic metrics
 * (e.g., ạ, ữ, ỗ, ặ) without clipping ascenders or tone marks.
 */
export function SplitReveal({
  text,
  as: Tag = 'h2',
  mode = 'words',
  className,
  immediate = false,
  delay = 0,
}: SplitRevealProps) {
  const ref = useRef<HTMLElement>(null);
  const normalized = text.normalize('NFC');

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || prefersReducedMotion()) return;
      registerGsapPlugins();

      // Use words + chars with generous vertical padding so Vietnamese stacked diacritics stay intact
      const split = SplitText.create(el, {
        type: mode === 'chars' ? 'words,chars' : mode === 'lines' ? 'lines' : 'words',
        wordsClass: 'inline-block align-baseline',
        charsClass: 'inline-block align-baseline',
        linesClass: 'block',
        reduceWhiteSpace: false,
      });

      const targets =
        mode === 'chars' ? split.chars : mode === 'lines' ? split.lines : split.words;

      gsap.fromTo(
        targets,
        {
          yPercent: 26,
          opacity: 0,
          filter: 'blur(4px)',
        },
        {
          yPercent: 0,
          opacity: 1,
          filter: 'blur(0px)',
          duration: dur.md,
          delay,
          ease: ease.out,
          stagger: mode === 'chars' ? stagger.chars : stagger.words,
          clearProps: 'transform,filter',
          ...(immediate
            ? {}
            : {
                scrollTrigger: {
                  trigger: el,
                  start: 'top 86%',
                  once: true,
                },
              }),
        },
      );

      return () => {
        split.revert();
      };
    },
    { scope: ref, dependencies: [normalized, mode, immediate, delay] },
  );

  return (
    <Tag ref={ref} className={cn('ds-split-reveal', className)}>
      {normalized}
    </Tag>
  );
}
