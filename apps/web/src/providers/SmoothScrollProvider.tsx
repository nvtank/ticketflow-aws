'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Lenis from 'lenis';
import { gsap, ScrollTrigger, registerGsapPlugins } from '@/lib/gsap';
import { stageTelemetry, useStageStore } from '@/lib/lenis';

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const menuOpen = useStageStore((s) => s.menuOpen);

  useEffect(() => {
    registerGsapPlugins();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncReduced = () => useStageStore.getState().setReducedMotion(mq.matches);
    syncReduced();
    mq.addEventListener('change', syncReduced);

    let lenis: Lenis | null = null;
    let tickerFn: ((time: number) => void) | null = null;
    let lastStoreSync = 0;

    const updateFallbackScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      stageTelemetry.progress = progress;
      stageTelemetry.velocity = 0;
      const now = performance.now();
      if (now - lastStoreSync > 60) {
        lastStoreSync = now;
        useStageStore.getState().setScrollMetrics(0, progress, 1);
      }
    };

    if (!mq.matches) {
      lenis = new Lenis({
        lerp: 0.09,
        smoothWheel: true,
        wheelMultiplier: 0.95,
      });
      useStageStore.getState().setLenis(lenis);

      lenis.on('scroll', (instance: Lenis) => {
        ScrollTrigger.update();
        const velocity = instance.velocity ?? 0;
        const progress = Number.isFinite(instance.progress) ? instance.progress : 0;
        const direction = (instance.direction === -1 ? -1 : 1) as 1 | -1;
        stageTelemetry.velocity = velocity;
        stageTelemetry.progress = progress;

        const now = performance.now();
        if (now - lastStoreSync > 48) {
          lastStoreSync = now;
          useStageStore.getState().setScrollMetrics(velocity, progress, direction);
        }
      });

      tickerFn = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);
    } else {
      window.addEventListener('scroll', updateFallbackScroll, { passive: true });
      updateFallbackScroll();
    }

    const onPointerMove = (e: PointerEvent) => {
      stageTelemetry.pointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      stageTelemetry.pointerY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      stageTelemetry.pointerActive = true;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Refresh ScrollTrigger once web fonts and images stabilize
    const refreshTriggers = () => ScrollTrigger.refresh();
    void document.fonts?.ready.then(() => {
      requestAnimationFrame(refreshTriggers);
    });
    window.addEventListener('load', refreshTriggers);

    return () => {
      mq.removeEventListener('change', syncReduced);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', updateFallbackScroll);
      window.removeEventListener('load', refreshTriggers);
      if (tickerFn) gsap.ticker.remove(tickerFn);
      lenis?.destroy();
      useStageStore.getState().setLenis(null);
    };
  }, []);

  // Stop Lenis whenever full-screen menu/modal is open
  useEffect(() => {
    const lenis = useStageStore.getState().lenis;
    if (!lenis) return;
    if (menuOpen) lenis.stop();
    else lenis.start();
  }, [menuOpen]);

  // Reset scroll metrics and refresh triggers on route transitions
  useEffect(() => {
    const lenis = useStageStore.getState().lenis;
    lenis?.scrollTo(0, { immediate: true });
    stageTelemetry.progress = 0;
    stageTelemetry.velocity = 0;
    const id = window.setTimeout(() => ScrollTrigger.refresh(), 160);
    return () => clearTimeout(id);
  }, [pathname]);

  return <>{children}</>;
}
