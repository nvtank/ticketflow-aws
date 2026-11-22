'use client';

import dynamic from 'next/dynamic';
import { type ReactNode } from 'react';
import { useStageStore } from '@/lib/lenis';
import { LightRibbonSvgFallback } from '@/three/Stage';

const StageCanvas = dynamic(() => import('@/three/Stage'), {
  ssr: false,
  loading: () => <LightRibbonSvgFallback />,
});

export function StageProvider({ children }: { children: ReactNode }) {
  const reducedMotion = useStageStore((s) => s.reducedMotion);

  return (
    <>
      {reducedMotion ? <LightRibbonSvgFallback /> : <StageCanvas />}
      {children}
    </>
  );
}
