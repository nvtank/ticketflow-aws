'use client';

import { useEffect, useRef } from 'react';
import { gsap } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';

export interface TiltOptions {
  maxAngle?: number;
  parallaxPx?: number;
  perspective?: number;
}

export function useTilt<T extends HTMLElement = HTMLElement>(options: TiltOptions = {}) {
  const { maxAngle = 8, parallaxPx = 12, perspective = 1100 } = options;
  const cardRef = useRef<T>(null);
  const mediaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    card.style.transformStyle = 'preserve-3d';

    const rxTo = gsap.quickTo(card, 'rotateX', { duration: 0.45, ease: 'power3.out' });
    const ryTo = gsap.quickTo(card, 'rotateY', { duration: 0.45, ease: 'power3.out' });
    const mxTo = mediaRef.current
      ? gsap.quickTo(mediaRef.current, 'x', { duration: 0.55, ease: 'power3.out' })
      : null;
    const myTo = mediaRef.current
      ? gsap.quickTo(mediaRef.current, 'y', { duration: 0.55, ease: 'power3.out' })
      : null;

    const onMove = (e: PointerEvent) => {
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const dx = nx - 0.5;
      const dy = ny - 0.5;

      card.style.setProperty('--spot-x', `${(nx * 100).toFixed(1)}%`);
      card.style.setProperty('--spot-y', `${(ny * 100).toFixed(1)}%`);
      card.style.setProperty('--spot-opacity', '1');

      gsap.set(card, { transformPerspective: perspective });
      rxTo(-dy * maxAngle * 2);
      ryTo(dx * maxAngle * 2);
      mxTo?.(-dx * parallaxPx * 2);
      myTo?.(-dy * parallaxPx * 2);
    };

    const onLeave = () => {
      card.style.setProperty('--spot-opacity', '0');
      gsap.to(card, {
        rotateX: 0,
        rotateY: 0,
        duration: 0.7,
        ease: 'expo.out',
        overwrite: 'auto',
      });
      if (mediaRef.current) {
        gsap.to(mediaRef.current, {
          x: 0,
          y: 0,
          duration: 0.7,
          ease: 'expo.out',
          overwrite: 'auto',
        });
      }
    };

    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerleave', onLeave);
    return () => {
      card.removeEventListener('pointermove', onMove);
      card.removeEventListener('pointerleave', onLeave);
    };
  }, [maxAngle, parallaxPx, perspective]);

  return { cardRef, mediaRef };
}
