'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { ArrowDownRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { useFrame, useLoader } from '@react-three/fiber';
import { View, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import { gsap, SplitText, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion, stagger } from '@/lib/motion';
import { STAGE_IMAGES } from '@/lib/images';
import { scrollToTarget, stageTelemetry, useStageStore } from '@/lib/lenis';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { useMagnetic } from '@/hooks/useMagnetic';
import { StageLink } from '@/components/nav/TicketTransition';
import { hasWebGLSupport } from '@/three/Stage';
import {
  heroBackdropFragmentShader,
  heroBackdropVertexShader,
} from '@/three/shaders/ribbon.glsl';

const subscribeNoop = () => () => {};

function HeroRipplePlane({ src, width, height }: { src: string; width: number; height: number }) {
  const texture = useLoader(THREE.TextureLoader, src);
  const meshRef = useRef<THREE.Mesh>(null);
  const smoothPtr = useRef(new THREE.Vector2(0, 0));

  const uniforms = useMemo(
    () => ({
      uTexture: { value: texture },
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uHover: { value: 0.85 },
      uResolution: { value: new THREE.Vector2(1440, 720) },
      uImageRes: { value: new THREE.Vector2(width, height) },
    }),
    [texture, width, height],
  );

  useFrame((state, delta) => {
    const mat = meshRef.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat) return;
    const dt = Math.min(delta, 0.05);
    const rate = 1 - Math.exp(-7 * dt);
    smoothPtr.current.x += (stageTelemetry.pointerX - smoothPtr.current.x) * rate;
    smoothPtr.current.y += (stageTelemetry.pointerY - smoothPtr.current.y) * rate;

    if (mat.uniforms.uTime) mat.uniforms.uTime.value = state.clock.elapsedTime;
    if (mat.uniforms.uPointer) (mat.uniforms.uPointer.value as THREE.Vector2).copy(smoothPtr.current);
    if (mat.uniforms.uResolution) {
      (mat.uniforms.uResolution.value as THREE.Vector2).set(state.size.width, state.size.height);
    }
  });

  return (
    <mesh ref={meshRef}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        vertexShader={heroBackdropVertexShader}
        fragmentShader={heroBackdropFragmentShader}
        uniforms={uniforms}
      />
    </mesh>
  );
}

const NEXT_SHOW_TARGET = Date.parse('2026-12-12T19:30:00+07:00');

function CountdownClock() {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const diff = now ? Math.max(0, NEXT_SHOW_TARGET - now) : 0;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);

  return (
    <div className="flex items-center gap-2 font-mono text-xs font-bold tracking-[0.12em] text-ink">
      <span>{now ? String(days).padStart(2, '0') : '20'}N</span>
      <span className="text-accent">:</span>
      <span>{now ? String(hours).padStart(2, '0') : '14'}H</span>
      <span className="text-accent">:</span>
      <span>{now ? String(mins).padStart(2, '0') : '30'}M</span>
      <span className="text-accent">:</span>
      <span>{now ? String(secs).padStart(2, '0') : '00'}S</span>
    </div>
  );
}

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const bridgeTitleRef = useRef<HTMLDivElement>(null);
  const ctaRef = useMagnetic<HTMLAnchorElement>(0.34);
  const reducedMotion = useStageStore((s) => s.reducedMotion);
  const webglReady = useSyncExternalStore(subscribeNoop, hasWebGLSupport, () => false);

  useSectionTheme(sectionRef, {
    code: 'SEC.01',
    label: 'SÂN KHẤU',
    navTheme: 'light',
    ribbonMode: 'hero',
  });

  useGSAP(
    () => {
      const h1 = headlineRef.current;
      const section = sectionRef.current;
      if (!h1 || !section || prefersReducedMotion()) return;
      registerGsapPlugins();

      // SplitText character "stage lights turn on" reveal + Fraunces variable wght 180 -> 780
      const split = SplitText.create(h1, {
        type: 'words,chars',
        wordsClass: 'inline-block align-baseline',
        charsClass: 'inline-block align-baseline',
        reduceWhiteSpace: false,
      });

      gsap.fromTo(
        split.chars,
        {
          opacity: 0,
          y: 28,
          filter: 'blur(8px)',
          fontVariationSettings: "'wght' 180, 'opsz' 144, 'SOFT' 80, 'WONK' 1",
        },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          fontVariationSettings: "'wght' 760, 'opsz' 144, 'SOFT' 35, 'WONK' 1",
          duration: dur.lg,
          stagger: stagger.chars,
          ease: ease.out,
          clearProps: 'filter',
        },
      );

      // Scroll-down bridge: headline scales gracefully upward toward the Navbar brand
      if (bridgeTitleRef.current) {
        gsap.to(bridgeTitleRef.current, {
          scale: 0.78,
          y: -76,
          opacity: 0.18,
          ease: 'none',
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: 'bottom 32%',
            scrub: 0.45,
          },
        });
      }

      return () => {
        split.revert();
      };
    },
    { scope: sectionRef },
  );

  const heroImg = STAGE_IMAGES.hero;

  return (
    <section
      ref={sectionRef}
      id="hero"
      className="ds-print-grid relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-24 pb-8 sm:pt-28"
    >
      {/* Top editorial ticket header strip */}
      <div className="stage-container relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-ink/20 pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/20 bg-paper-2 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.16em] text-ink uppercase">
            <Sparkles className="size-3 text-accent" />
            DAYLIGHT STAGE · EDITION 2026
          </span>
          <span className="hidden font-mono text-[11px] tracking-[0.14em] text-ink-soft uppercase sm:inline">
            SÂN KHẤU CONCERT GIỮA BAN NGÀY
          </span>
        </div>
        <span className="ds-mono text-ink-soft">21°01&apos;N 105°51&apos;E · VIỆT NAM</span>
      </div>

      {/* Main asymmetric display stage + luminous daylight backdrop */}
      <div className="stage-container relative z-10 my-auto py-8 sm:py-10">
        <div ref={bridgeTitleRef} className="relative z-20 will-change-transform">
          <p className="eyebrow mb-4">TẠO CONCERT · CHỌN GHẾ THỜI GIAN THỰC · VÉ ĐỘC BẢN</p>
          <h1
            ref={headlineRef}
            className="ds-display max-w-[14ch] text-[clamp(3.6rem,11.2vw,12.5rem)] font-semibold text-ink"
          >
            Sân Khấu Ánh Sáng
          </h1>
        </div>

        {/* Asymmetric editorial grid: daylight ripple landscape frame + CTA & manifesto */}
        <div className="stage-grid-12 relative z-10 mt-8 items-end sm:mt-10">
          {/* Landscape Hero Stage Photo with WebGL pointer ripple overlay (8 cols on desktop) */}
          <div className="relative col-span-12 overflow-hidden rounded-[18px] border border-ink/20 bg-paper-2 shadow-[0_24px_60px_-28px_rgba(18,17,16,0.28)] lg:col-span-8">
            <div data-cursor-image className="relative aspect-[16/9] w-full overflow-hidden">
              {/* Immediate SSR LCP image (priority + fetchPriority="high") */}
              <Image
                src={heroImg.src}
                alt={heroImg.alt}
                width={heroImg.width}
                height={heroImg.height}
                priority
                fetchPriority="high"
                placeholder="blur"
                blurDataURL={heroImg.blurDataURL}
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="size-full object-cover"
              />
              {/* Bright daylight paper lift so shadows stay airy & legible */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-paper/35 via-transparent to-highlight/15"
              />
              {/* Interactive WebGL pointer-ripple displacement view inside the single shared Canvas */}
              {!reducedMotion && webglReady && (
                <div className="pointer-events-none absolute inset-0 hidden sm:block">
                  <View className="size-full">
                    <OrthographicCamera makeDefault position={[0, 0, 1]} left={-1} right={1} top={1} bottom={-1} />
                    <HeroRipplePlane src={heroImg.src} width={heroImg.width} height={heroImg.height} />
                  </View>
                </div>
              )}

              {/* Printed edition badge inside frame — compact on mobile so stage light shines */}
              <div className="absolute right-3 bottom-3 left-3 hidden items-center justify-between gap-2 rounded-xl border border-ink/15 bg-paper/90 px-4 py-2.5 backdrop-blur-md sm:flex">
                <span className="ds-mono text-ink">
                  LIVE STAGE FEED · DI CHUỘT ĐỂ GỢN SÓNG ÁNH SÁNG
                </span>
                <span className="rounded bg-accent px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  DAYLIGHT 1800PX
                </span>
              </div>
            </div>
          </div>

          {/* Right editorial manifesto + magnetic actions (4 cols on desktop) */}
          <div className="col-span-12 flex flex-col justify-between gap-6 lg:col-span-4 lg:pl-3">
            <p className="text-base leading-relaxed text-ink-soft sm:text-lg">
              Mọi đêm diễn bắt đầu từ khoảnh khắc bạn cầm tấm vé trên tay. Giấy kem in offset, mực
              đen sắc nét, ánh đèn sân khấu đổi màu theo từng concert — và chỗ ngồi được khóa chuẩn
              xác từng giây.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <StageLink
                ref={ctaRef}
                href="/events"
                data-cursor="buy"
                data-cursor-label="SĂN VÉ"
                className="ds-stub-shape inline-flex min-h-13 items-center gap-2.5 bg-accent px-7 font-mono text-xs font-bold tracking-[0.12em] text-white uppercase no-underline transition-colors hover:bg-ink hover:text-paper"
              >
                Khám phá show diễn
                <ArrowUpRight className="size-4" />
              </StageLink>
              <StageLink
                href="/organizer/events/new"
                data-cursor="magnet"
                className="inline-flex min-h-13 items-center gap-2 rounded-[10px] border border-dashed border-ink/35 bg-paper-2 px-5 font-mono text-xs font-semibold tracking-[0.1em] text-ink uppercase no-underline transition-colors hover:border-ink hover:bg-highlight"
              >
                Tạo concert
              </StageLink>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom mono ticket stub footer bar: NEXT SHOW + Countdown + Scroll down cue */}
      <div className="stage-container relative z-10 mt-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-ink/25 bg-paper-2/90 px-5 py-3.5 backdrop-blur-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-2.5 rounded-full bg-accent" aria-hidden="true" />
            <span className="ds-mono text-ink">NEXT SHOW — 12.12.2026 — HÀ NỘI</span>
            <span className="hidden text-ink-soft sm:inline">·</span>
            <span className="hidden text-xs font-medium text-ink-soft sm:inline">
              Ánh Sáng Ban Ngày Live
            </span>
          </div>

          <div className="flex items-center gap-5">
            <CountdownClock />
            <button
              type="button"
              onClick={() => scrollToTarget('#featured-concerts')}
              className="hidden items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.14em] text-accent uppercase hover:text-ink md:inline-flex"
            >
              Cuộn xuống <ArrowDownRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
