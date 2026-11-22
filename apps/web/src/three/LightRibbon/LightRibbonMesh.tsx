'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { stageTelemetry, useStageStore } from '@/lib/lenis';
import { SECONDARY_ACCENT } from '@/lib/colors';
import { lightRibbonFragmentShader, lightRibbonVertexShader } from '../shaders/ribbon.glsl';

export function LightRibbonMesh({ isMobile = false }: { isMobile?: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const smoothProgress = useRef(0);
  const smoothVelocity = useRef(0);
  const smoothPointer = useRef(new THREE.Vector2(0, 0));
  const targetAccent = useRef(new THREE.Color('#FF4A1C'));

  const geometry = useMemo(() => {
    const segX = isMobile ? 64 : 150;
    const segY = isMobile ? 6 : 12;
    return new THREE.PlaneGeometry(1, 1, segX, segY);
  }, [isMobile]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uVelocity: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uMode: { value: 0 },
      uAccent: { value: new THREE.Color('#FF4A1C') },
      uAccent2: { value: new THREE.Color(SECONDARY_ACCENT) },
    }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((state, delta) => {
    const mat = meshRef.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat) return;

    const dt = Math.min(delta, 0.05);
    const lerpRate = 1 - Math.exp(-6.5 * dt);

    smoothProgress.current += (stageTelemetry.progress - smoothProgress.current) * lerpRate;
    smoothVelocity.current += (stageTelemetry.velocity - smoothVelocity.current) * lerpRate;
    smoothPointer.current.x += (stageTelemetry.pointerX - smoothPointer.current.x) * lerpRate;
    smoothPointer.current.y += (stageTelemetry.pointerY - smoothPointer.current.y) * lerpRate;

    const currentHex = useStageStore.getState().accentColor;
    targetAccent.current.set(currentHex);

    const u = mat.uniforms;
    if (u.uTime) u.uTime.value = state.clock.elapsedTime;
    if (u.uProgress) u.uProgress.value = smoothProgress.current;
    if (u.uVelocity) u.uVelocity.value = smoothVelocity.current;
    if (u.uPointer) (u.uPointer.value as THREE.Vector2).copy(smoothPointer.current);
    if (u.uAccent) (u.uAccent.value as THREE.Color).lerp(targetAccent.current, lerpRate);
  });

  return (
    <mesh ref={meshRef} geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={lightRibbonVertexShader}
        fragmentShader={lightRibbonFragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
