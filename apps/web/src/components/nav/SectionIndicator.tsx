'use client';

import { useStageStore } from '@/lib/lenis';
import { ScrambleText } from '@/components/ui/ScrambleText';
import { cn } from '@/lib/utils';

export function SectionIndicator({ className }: { className?: string }) {
  const activeSection = useStageStore((s) => s.activeSection);
  const navTheme = useStageStore((s) => s.navTheme);
  const text = `${activeSection.code} / ${activeSection.label}`;

  return (
    <div
      aria-live="off"
      className={cn(
        'hidden items-center gap-2 rounded-full border border-dashed px-3 py-1 lg:inline-flex',
        navTheme === 'dark'
          ? 'border-paper/25 bg-paper/10 text-paper'
          : 'border-ink/20 bg-paper text-ink',
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
      <ScrambleText
        text={text}
        className="text-[10px] font-semibold tracking-[0.14em] uppercase"
      />
    </div>
  );
}
