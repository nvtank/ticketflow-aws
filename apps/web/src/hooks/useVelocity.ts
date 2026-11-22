'use client';

import { useStageStore } from '@/lib/lenis';

export function useVelocity() {
  return useStageStore((s) => s.velocity);
}

export function useScrollProgress() {
  return useStageStore((s) => s.scrollProgress);
}
