'use client';

import { useEffect, type ReactNode } from 'react';
import { useStageStore, type CursorMode } from '@/lib/lenis';
import { Cursor } from '@/components/ui/Cursor';

const VALID_MODES = new Set<CursorMode>(['default', 'view', 'drag', 'buy', 'magnet', 'hidden']);

export function CursorProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointer.matches || reduced.matches) return;

    document.body.classList.add('ds-custom-cursor');

    const resolveTarget = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      if (!el) {
        useStageStore.getState().setCursor('default');
        useStageStore.getState().setCursorOnImage(false);
        return;
      }

      const cursorEl = el.closest('[data-cursor]');
      const rawMode = cursorEl?.getAttribute('data-cursor') as CursorMode | null;
      const customLabel = cursorEl?.getAttribute('data-cursor-label') ?? '';
      const mode: CursorMode = rawMode && VALID_MODES.has(rawMode) ? rawMode : 'default';

      const overImage = Boolean(el.closest('[data-cursor-image], img, figure'));
      const store = useStageStore.getState();
      if (store.cursorMode !== mode || store.cursorLabel !== customLabel) {
        store.setCursor(mode, customLabel);
      }
      if (store.cursorOnImage !== overImage) {
        store.setCursorOnImage(overImage);
      }
    };

    const onOver = (e: PointerEvent) => resolveTarget(e.target);
    const onLeaveDoc = () => useStageStore.getState().setCursor('hidden');
    const onEnterDoc = () => useStageStore.getState().setCursor('default');

    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerleave', onLeaveDoc);
    document.addEventListener('pointerenter', onEnterDoc);

    return () => {
      document.body.classList.remove('ds-custom-cursor');
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerleave', onLeaveDoc);
      document.removeEventListener('pointerenter', onEnterDoc);
    };
  }, []);

  return (
    <>
      {children}
      <Cursor />
    </>
  );
}
