import Link from 'next/link';
import { cn } from '@/lib/utils';

export function Wordmark() {
  return (
    <span className="tick-wordmark">
      <svg viewBox="0 0 54 44" aria-hidden="true" fill="#ff5426">
        <g transform="rotate(-12 27 22)">
          <path
            fillRule="evenodd"
            d="M9 6h26v32H9a5 5 0 0 1-5-5v-6a5 5 0 0 0 0-10v-6a5 5 0 0 1 5-5Zm1 15 10 10 13-16-4-3-10 11-5-5Z"
          />
          <path d="M38 6h7q5 0 5 5v6a5 5 0 0 0 0 10v6q0 5-5 5h-7Z" />
        </g>
      </svg>
      <span>TickFlow</span>
    </span>
  );
}

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="TickFlow · Trang chủ"
      className={cn('inline-flex no-underline', light ? 'text-paper' : 'text-ink')}
    >
      <Wordmark />
    </Link>
  );
}
