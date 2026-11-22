'use client';

import { useEffect, type RefObject } from 'react';
import { ScrollTrigger, registerGsapPlugins } from '@/lib/gsap';
import { useStageStore, type NavTheme } from '@/lib/lenis';

export interface SectionThemeConfig {
  code: string;
  label: string;
  navTheme?: NavTheme;
  ribbonMode?: 'hero' | 'rail' | 'wave' | 'ticket' | 'footer';
}

export function useSectionTheme(
  ref: RefObject<HTMLElement | null>,
  config: SectionThemeConfig,
) {
  const { code, label, navTheme = 'light', ribbonMode } = config;

  useEffect(() => {
    registerGsapPlugins();
    const el = ref.current;
    if (!el) return;

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: 'top 52%',
      end: 'bottom 48%',
      onToggle: (self) => {
        if (!self.isActive) return;
        const store = useStageStore.getState();
        store.setActiveSection({ code, label });
        store.setNavTheme(navTheme);
        if (ribbonMode) store.setRibbonMode(ribbonMode);
      },
    });

    return () => {
      trigger.kill();
    };
  }, [ref, code, label, navTheme, ribbonMode]);
}
