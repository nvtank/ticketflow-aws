'use client';

import { useEffect, useRef } from 'react';
import { gsap, ScrollTrigger } from '@/lib/gsap';
import { stageTelemetry } from '@/lib/lenis';
import { useSeatPreview } from './seat-preview';
import { usePass, passArtwork } from './pass-state';
import { makePass } from './pass-model';
import { storyPath, ease, mix, clamp, type Stop } from './story-path';

export function FlyingPass() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const root = el.parentElement!;
    const origin = root.querySelector<HTMLElement>('#pass-origin')!;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const pass = makePass(el);
    let path: Stop[] = [];
    let paint: (s: number) => string;
    const wash = root.querySelector<HTMLElement>('.story-wash')!;
    const choreography = gsap.matchMedia();
    choreography.add('(prefers-reduced-motion: no-preference)', () => {
      // Scrub both sides of each handoff on a common clock, including on reverse scroll.
      function handoff(id: string, outgoing: string, incoming: string, side: number) {
        const before = root.querySelector(outgoing)!;
        const after = root.querySelector(incoming)!;
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root.querySelector(id),
            start: 'top 84%',
            end: 'top 14%',
            scrub: true,
          },
        });
        tl.to(
          before,
          {
            y: -44,
            xPercent: side * 4,
            rotation: side * 2,
            scale: 0.94,
            opacity: 0.36,
            ease: 'power1.in',
            duration: 0.8,
          },
          0,
        ).from(
          after,
          {
            y: 60,
            xPercent: -side * 5,
            rotation: -side * 2,
            scale: 0.94,
            opacity: 0.24,
            ease: 'power1.out',
            duration: 0.8,
          },
          0.2,
        );
      }
      handoff('#box-office', '.record-mask', '#box-office>div>div:last-child', 1);
      handoff('#lineup', '#box-office>div>div:first-child', '#lineup ul', -1);
      handoff('#ticket-showcase', '#seat-views>div', '#ticket-showcase [data-print-desk]', 1);
      handoff('#gallery', '#schedule .stage-container', '#gallery .film-top', -1);
      handoff('#faq', '.film-strip', '#faq>div:last-child', 1);
    });
    let previousY = -1;
    let w = 0;
    let lastFlip = 0;
    let tilt = 0,
      yaw = 0;
    let lastScroll = window.scrollY;
    let velocity = 0;
    let hovered = false;
    const enter = () => {
      hovered = true;
    };
    const leave = () => {
      hovered = false;
    };
    origin.addEventListener('pointerenter', enter);
    origin.addEventListener('pointerleave', leave);

    function measure() {
      const scene = storyPath(root, origin);
      path = scene.path;
      const blend = scene.colors.map(([start, color], i) => {
        const [end, next] = scene.colors[i + 1] ?? [start + 1, color];
        const interpolate = gsap.utils.interpolate(color, next);
        return { start, end, interpolate };
      });
      paint = (s) => {
        const stop = blend.find((v) => v.end > s) ?? blend[blend.length - 1]!;
        return stop.interpolate(ease(clamp((s - stop.start) / Math.max(1, stop.end - stop.start))));
      };
      previousY = -1;
      w = path[0]!.width;
      el.style.width = w + 'px';
      el.style.height = w * (el.hasAttribute('data-flat') ? 0.5 : 0.75) + 'px';
      draw(gsap.ticker.time);
    }
    function draw(time: number) {
      if (document.hidden || !path.length) return;
      const s = window.scrollY;
      const reduced = media.matches;
      if (s !== previousY) {
        wash.style.backgroundColor = paint(s);
        previousY = s;
      }
      let i = 0;
      while (!reduced && i + 1 < path.length && s > path[i + 1]!.scroll) i++;
      const a = path[i]!,
        b = path[i + 1] ?? a;
      const t = reduced
        ? 0
        : gsap.utils.clamp(0, 1, (s - a.scroll) / Math.max(1, b.scroll - a.scroll));
      const u = ease(t);
      const v = reduced ? 0 : Math.sin(Math.PI * t);
      const size = mix(a.width, b.width, u);
      const x = mix(a.x, b.x, u);
      if (innerWidth < 960) {
        // Slip behind controls while the pass is docked on the narrow outer margin.
        el.style.opacity = String(0.28 + 0.72 * clamp((size / innerWidth - 0.085) / 0.14));
      } else if (el.style.opacity) el.style.removeProperty('opacity');
      const y =
        mix(a.y, b.y, u) - (reduced ? s : 0) + (reduced ? 0 : Math.sin(time * 1.6) * size * 0.016);
      const sc = size / w;
      const angle = mix(a.angle, b.angle, u) + (reduced ? 0 : Math.sin(time * 1.12) * 3 + v * 14);
      velocity += (gsap.utils.clamp(-1, 1, (s - lastScroll) / 40) - velocity) * 0.12;
      lastScroll = s;
      const { flips, color, title, artwork } = usePass.getState();
      const dt = Math.min(4, gsap.ticker.deltaRatio(60));
      lastFlip = reduced ? flips : mix(lastFlip, flips, 1 - Math.pow(0.908, dt));
      const intensity = hovered ? 0.36 : 0.14;
      const response = 1 - Math.pow(0.92, dt);
      yaw = mix(yaw, stageTelemetry.pointerX * intensity, response);
      tilt = mix(tilt, stageTelemetry.pointerY * intensity, response);
      const rx = reduced ? 0 : 0.13 + tilt + 0.12 * Math.sin(time * 1.85) + velocity * 0.44;
      const ry =
        (2 * mix(a.turn, b.turn, u) + lastFlip) * Math.PI +
        (reduced ? 0 : -0.18 + yaw + 0.18 * Math.cos(time * 1.24));
      el.style.transform =
        'translate3d(' +
        x +
        'px,' +
        y +
        'px,0) translate(-50%,-50%) rotate(' +
        angle +
        'deg) scale(' +
        sc +
        ')';
      pass.draw(
        rx,
        ry,
        useSeatPreview.getState().zone,
        reduced,
        color,
        title.trim(),
        passArtwork[artwork]!.src,
      );
    }
    measure();
    let refreshFrame = 0;
    const observer = new ResizeObserver(() => {
      measure();
      cancelAnimationFrame(refreshFrame);
      refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
    });
    observer.observe(root);
    observer.observe(origin);
    for (const section of root.querySelectorAll('section')) observer.observe(section);
    window.addEventListener('resize', measure);
    gsap.ticker.add(draw);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(refreshFrame);
      choreography.revert();
      gsap.ticker.remove(draw);
      window.removeEventListener('resize', measure);
      origin.removeEventListener('pointerenter', enter);
      origin.removeEventListener('pointerleave', leave);
      pass.dispose();
    };
  }, []);
  return (
    <>
      <div className="story-wash" aria-hidden="true" />
      <div ref={ref} className="flying-pass" aria-hidden="true" />
    </>
  );
}
