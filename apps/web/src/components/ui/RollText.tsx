'use client';

import { cn } from '@/lib/utils';

export function RollText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span className={cn('relative inline-flex overflow-hidden align-top leading-[1.15]', className)}>
      <span className="inline-block transition-transform duration-300 ease-[cubic-bezier(0.7,0,0.2,1)] motion-safe:group-hover:-translate-y-full">
        {text}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 inline-block translate-y-full text-accent transition-transform duration-300 ease-[cubic-bezier(0.7,0,0.2,1)] motion-safe:group-hover:translate-y-0"
      >
        {text}
      </span>
    </span>
  );
}
