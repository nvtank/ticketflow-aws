'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { gsap } from '@/lib/gsap';
import { useStageStore } from '@/lib/lenis';

function subscribeFinePointer(cb: () => void) {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  fine.addEventListener('change', cb);
  reduced.addEventListener('change', cb);
  return () => {
    fine.removeEventListener('change', cb);
    reduced.removeEventListener('change', cb);
  };
}

function getFinePointerSnapshot() {
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function Cursor() {
  const enabled = useSyncExternalStore(subscribeFinePointer, getFinePointerSnapshot, () => false);
  const dotRef = useRef<HTMLDivElement>(null);
  const mode = useStageStore((s) => s.cursorMode);
  const label = useStageStore((s) => s.cursorLabel);
  const onImage = useStageStore((s) => s.cursorOnImage);

  useEffect(() => {
    if (!enabled || !dotRef.current) return;
    const node = dotRef.current;

    const xTo = gsap.quickTo(node, 'x', { duration: 0.24, ease: 'power3.out' });
    const yTo = gsap.quickTo(node, 'y', { duration: 0.24, ease: 'power3.out' });

    const onMove = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target.closest('[data-cursor="magnet"]') : null;
      if (target) {
        const rect = target.getBoundingClientRect();
        xTo(rect.left + rect.width / 2 + (e.clientX - (rect.left + rect.width / 2)) * 0.25);
        yTo(rect.top + rect.height / 2 + (e.clientY - (rect.top + rect.height / 2)) * 0.25);
      } else {
        xTo(e.clientX);
        yTo(e.clientY);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [enabled]);

  if (!enabled || mode === 'hidden') return null;

  const isView = mode === 'view';
  const isDrag = mode === 'drag';
  const isBuy = mode === 'buy';
  const isMagnet = mode === 'magnet';
  const isDefault = mode === 'default';

  return (
    <div
      ref={dotRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[100] -translate-x-1/2 -translate-y-1/2 will-change-transform"
      style={{
        mixBlendMode: isDefault && onImage ? 'difference' : 'normal',
      }}
    >
      {isDefault && (
        <span
          className="block rounded-full transition-[width,height,background-color] duration-200"
          style={{
            width: onImage ? 22 : 10,
            height: onImage ? 22 : 10,
            backgroundColor: onImage ? '#FFFFFF' : 'var(--ink)',
          }}
        />
      )}

      {isView && (
        <span className="flex size-[90px] items-center justify-center rounded-full border border-ink/20 bg-ink font-mono text-[11px] font-bold tracking-[0.18em] text-paper shadow-lg">
          {label || 'XEM'}
        </span>
      )}

      {isDrag && (
        <span className="flex h-11 items-center gap-2 rounded-full border border-ink bg-highlight px-4 font-mono text-[11px] font-bold tracking-[0.14em] text-ink shadow-md">
          <span aria-hidden="true">←</span>
          {label || 'KÉO'}
          <span aria-hidden="true">→</span>
        </span>
      )}

      {isBuy && (
        <span className="ds-stub-shape flex h-11 items-center gap-2 bg-accent px-4 font-mono text-[11px] font-bold tracking-[0.14em] text-white shadow-lg">
          <span className="size-1.5 rounded-full bg-highlight" />
          {label || 'MUA VÉ'}
        </span>
      )}

      {isMagnet && (
        <span className="flex size-11 items-center justify-center rounded-full border border-dashed border-accent bg-accent/15" />
      )}
    </div>
  );
}
