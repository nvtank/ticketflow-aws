import Link from 'next/link';
import { cn } from '@/lib/utils';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="TikFlow · Trang chủ"
      className={cn(
        'inline-flex items-center gap-2.5 font-display text-2xl font-bold tracking-[-0.04em] no-underline',
        light ? 'text-paper' : 'text-ink',
      )}
    >
      <span className="inline-flex size-8 items-center justify-center rounded-[7px] bg-accent font-mono text-[11px] font-bold tracking-wider text-white">
        TF
      </span>
      <span>
        TikFlow<sup className="ml-0.5 font-mono text-[10px]">®</sup>
      </span>
    </Link>
  );
}
