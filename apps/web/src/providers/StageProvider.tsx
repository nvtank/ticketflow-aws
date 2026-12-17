'use client';

import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { type ReactNode } from 'react';
import { useStageStore } from '@/lib/lenis';
import { LightRibbonSvgFallback } from '@/three/Stage';

const StageCanvas = dynamic(() => import('@/three/Stage'), {
  ssr: false,
  loading: () => <LightRibbonSvgFallback />,
});

export function StageProvider({ children }: { children: ReactNode }) {
  const home = usePathname() === '/';
  const reducedMotion = useStageStore((s) => s.reducedMotion);

  return (
    <>
      {!home && (
        <div className="ds-stage-background" aria-hidden="true">
          {reducedMotion ? <LightRibbonSvgFallback /> : <StageCanvas />}
        </div>
      )}
      {children}
    </>
  );
}
