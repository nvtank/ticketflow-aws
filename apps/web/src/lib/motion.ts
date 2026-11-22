'use client';

import { CustomEase, registerGsapPlugins } from './gsap';

let stageEaseInstance: gsap.EaseFunction | string = 'power4.inOut';

export function getStageEase(): gsap.EaseFunction | string {
  if (typeof window !== 'undefined' && typeof stageEaseInstance === 'string') {
    registerGsapPlugins();
    try {
      stageEaseInstance = CustomEase.create('stage', '0.7,0,0.2,1');
    } catch {
      stageEaseInstance = 'power4.inOut';
    }
  }
  return stageEaseInstance;
}

export const ease = {
  out: 'expo.out',
  inOut: 'power4.inOut',
  get stage() {
    return getStageEase();
  },
} as const;

export const dur = {
  xs: 0.3,
  sm: 0.6,
  md: 0.9,
  lg: 1.4,
} as const;

export const stagger = {
  chars: 0.02,
  words: 0.06,
  items: 0.08,
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
