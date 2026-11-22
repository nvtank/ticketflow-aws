import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn(
        'min-w-0 rounded-[14px] border border-ink/12 bg-paper-2 p-5 text-ink shadow-[0_1px_0_rgba(18,17,16,0.04)] sm:p-6',
        className,
      )}
      {...props}
    />
  );
}
