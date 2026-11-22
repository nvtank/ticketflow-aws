import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-12 min-w-0 w-full rounded-[10px] border border-ink/20 bg-paper px-4 text-base text-ink outline-none transition-colors placeholder:text-ink-soft/75 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-offset-2 focus-visible:outline-accent aria-invalid:border-danger disabled:opacity-50 sm:text-sm',
        className,
      )}
      {...props}
    />
  );
}
