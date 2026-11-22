'use client';

import {
  Component,
  Suspense,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { View } from '@react-three/drei';
import { LightRibbonMesh } from './LightRibbon/LightRibbonMesh';

let cachedWebGLSupport: boolean | null = null;

/**
 * Safely probes WebGL availability once on the client without instantiating
 * THREE.WebGLRenderer, preventing noisy console errors on WebGL-disabled runtimes.
 */
export function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    cachedWebGLSupport = Boolean(gl);
    if (gl && 'getExtension' in gl) {
      (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedWebGLSupport = false;
  }
  return cachedWebGLSupport;
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function subscribeMobile(cb: () => void) {
  const mq = window.matchMedia('(max-width: 768px)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function subscribeHidden(cb: () => void) {
  document.addEventListener('visibilitychange', cb);
  return () => document.removeEventListener('visibilitychange', cb);
}

const subscribeNoop = () => () => {};

export function LightRibbonSvgFallback() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] overflow-hidden opacity-30"
    >
      <svg viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none" className="size-full">
        <defs>
          <linearGradient id="ds-ribbon-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.15" />
            <stop offset="50%" stopColor="var(--accent)" stopOpacity="0.7" />
            <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <path
          d="M-80 280 C 260 120, 580 480, 920 260 C 1180 90, 1340 300, 1520 210"
          stroke="url(#ds-ribbon-grad)"
          strokeWidth="44"
          strokeLinecap="round"
        />
        <path
          d="M-80 280 C 260 120, 580 480, 920 260 C 1180 90, 1340 300, 1520 210"
          stroke="var(--paper)"
          strokeWidth="2"
          strokeDasharray="6 10"
          strokeOpacity="0.7"
        />
      </svg>
    </div>
  );
}

export default function Stage() {
  const webglReady = useSyncExternalStore(subscribeNoop, hasWebGLSupport, () => false);
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia('(max-width: 768px)').matches,
    () => false,
  );
  const hidden = useSyncExternalStore(
    subscribeHidden,
    () => document.hidden,
    () => false,
  );
  const [contextLost, setContextLost] = useState(false);

  if (!webglReady || contextLost) {
    return <LightRibbonSvgFallback />;
  }

  return (
    <WebGLErrorBoundary fallback={<LightRibbonSvgFallback />}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] size-full">
        <Canvas
          dpr={isMobile ? [1, 1.35] : [1, 1.75]}
          frameloop={hidden ? 'never' : 'always'}
          camera={{ position: [0, 0, 7.5], fov: 42, near: 0.1, far: 100 }}
          gl={{
            alpha: true,
            antialias: !isMobile,
            powerPreference: 'high-performance',
          }}
          eventSource={typeof document !== 'undefined' ? document.body : undefined}
          eventPrefix="client"
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            canvas.addEventListener('webglcontextlost', onLost, { once: true });
          }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          <Suspense fallback={null}>
            <LightRibbonMesh isMobile={isMobile} />
            <View.Port />
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
