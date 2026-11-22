import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import type { VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] font-mono text-[12px] font-semibold tracking-[0.08em] uppercase transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-offset-4 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-ink text-paper hover:bg-accent hover:text-white',
        accent: 'bg-accent text-white hover:bg-ink hover:text-paper',
        stub: 'ds-stub-shape bg-accent px-6 text-white hover:bg-ink hover:text-paper',
        secondary: 'border border-ink/15 bg-paper-2 text-ink hover:bg-highlight hover:border-ink',
        outline:
          'border border-dashed border-ink/35 bg-transparent text-ink hover:border-solid hover:border-ink hover:bg-highlight',
        ghost: 'bg-transparent text-ink hover:bg-paper-2',
      },
      size: {
        default: 'min-h-11 px-5 py-2.5',
        sm: 'min-h-9 px-3.5 py-2 text-[11px]',
        lg: 'min-h-13 px-7 py-3.5 text-[12px]',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  children,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean }) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      data-slot="button"
      data-cursor="magnet"
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, className }), loading && 'relative overflow-hidden')}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {children}
          {loading && (
            <span
              aria-hidden="true"
              className="ds-perf-loading pointer-events-none absolute inset-x-0 bottom-0 h-1.5 opacity-80"
            />
          )}
        </>
      )}
    </Component>
  );
}
