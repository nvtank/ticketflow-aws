import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Badge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[6px] border border-dashed border-ink/25 bg-paper px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.12em] text-ink uppercase',
        className,
      )}
      {...props}
    />
  );
}
