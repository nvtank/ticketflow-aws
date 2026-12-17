'use client';

import { useEffect, type ReactNode } from 'react';
import { useStageStore, type CursorMode } from '@/lib/lenis';
import { Cursor } from '@/components/ui/Cursor';

const VALID_MODES = new Set<CursorMode>(['default', 'view', 'drag', 'buy', 'magnet', 'hidden']);

export function CursorProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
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
    document.addEventListener('pointerover', onOver, { capture: true, passive: true });
    return () => document.removeEventListener('pointerover', onOver, true);
  }, []);

  return (
    <>
      {children}
      <Cursor />
    </>
  );
}
