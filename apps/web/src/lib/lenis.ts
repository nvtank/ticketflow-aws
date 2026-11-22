'use client';

import type Lenis from 'lenis';
import { create } from 'zustand';
import { DEFAULT_ACCENT } from './colors';
import { gsap } from './gsap';

export type CursorMode = 'default' | 'view' | 'drag' | 'buy' | 'magnet' | 'hidden';
export type NavTheme = 'light' | 'dark';

export interface ActiveSectionInfo {
  code: string;
  label: string;
}

export interface FlipPosterPayload {
  src: string;
  slug: string;
  rect: { left: number; top: number; width: number; height: number };
  accentColor?: string;
}

interface StageStore {
  lenis: Lenis | null;
  velocity: number;
  scrollProgress: number;
  scrollDirection: 1 | -1;
  ribbonMode: 'hero' | 'rail' | 'wave' | 'ticket' | 'footer';
  activeSection: ActiveSectionInfo;
  navTheme: NavTheme;
  accentColor: string;
  cursorMode: CursorMode;
  cursorLabel: string;
  cursorOnImage: boolean;
  reducedMotion: boolean;
  ticketCount: number;
  menuOpen: boolean;
  flipPoster: FlipPosterPayload | null;
  setLenis: (lenis: Lenis | null) => void;
  setScrollMetrics: (velocity: number, progress: number, direction: 1 | -1) => void;
  setRibbonMode: (mode: StageStore['ribbonMode']) => void;
  setActiveSection: (section: ActiveSectionInfo) => void;
  setNavTheme: (theme: NavTheme) => void;
  setAccentColor: (hex: string) => void;
  setCursor: (mode: CursorMode, label?: string) => void;
  setCursorOnImage: (onImage: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setTicketCount: (count: number) => void;
  bumpTicketCount: (delta?: number) => void;
  setMenuOpen: (open: boolean) => void;
  setFlipPoster: (payload: FlipPosterPayload | null) => void;
}

export const useStageStore = create<StageStore>((set) => ({
  lenis: null,
  velocity: 0,
  scrollProgress: 0,
  scrollDirection: 1,
  ribbonMode: 'hero',
  activeSection: { code: 'SEC.01', label: 'SÂN KHẤU' },
  navTheme: 'light',
  accentColor: DEFAULT_ACCENT,
  cursorMode: 'default',
  cursorLabel: '',
  cursorOnImage: false,
  reducedMotion: false,
  ticketCount: 0,
  menuOpen: false,
  flipPoster: null,
  setLenis: (lenis) => set({ lenis }),
  setScrollMetrics: (velocity, scrollProgress, scrollDirection) =>
    set({ velocity, scrollProgress, scrollDirection }),
  setRibbonMode: (ribbonMode) => set({ ribbonMode }),
  setActiveSection: (activeSection) => set({ activeSection }),
  setNavTheme: (navTheme) => set({ navTheme }),
  setAccentColor: (accentColor) => {
    set({ accentColor });
    if (typeof document !== 'undefined') {
      gsap.to(document.documentElement, {
        '--accent': accentColor,
        '--primary': accentColor,
        '--ring': accentColor,
        duration: 0.75,
        ease: 'expo.out',
        overwrite: 'auto',
      });
    }
  },
  setCursor: (cursorMode, cursorLabel = '') => set({ cursorMode, cursorLabel }),
  setCursorOnImage: (cursorOnImage) => set({ cursorOnImage }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setTicketCount: (ticketCount) => set({ ticketCount }),
  bumpTicketCount: (delta = 1) => set((s) => ({ ticketCount: Math.max(0, s.ticketCount + delta) })),
  setMenuOpen: (menuOpen) => set({ menuOpen }),
  setFlipPoster: (flipPoster) => set({ flipPoster }),
}));

/** Shared mutable live telemetry read inside RAF / Three.js useFrame without React re-renders. */
export const stageTelemetry = {
  velocity: 0,
  progress: 0,
  pointerX: 0,
  pointerY: 0,
  pointerActive: false,
  ribbonPhase: 0,
};

export function scrollToTarget(target: string | number | HTMLElement, offset = -92) {
  const lenis = useStageStore.getState().lenis;
  if (lenis) {
    lenis.scrollTo(target, {
      offset,
      duration: 1.15,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    });
    return;
  }
  if (typeof window === 'undefined') return;
  if (typeof target === 'number') {
    window.scrollTo({ top: target, behavior: 'smooth' });
  } else if (typeof target === 'string') {
    const el = document.querySelector(target);
    el?.scrollIntoView({ behavior: 'smooth' });
  } else {
    target.scrollIntoView({ behavior: 'smooth' });
  }
}

export function pauseSmoothScroll() {
  useStageStore.getState().lenis?.stop();
}

export function resumeSmoothScroll() {
  useStageStore.getState().lenis?.start();
}
