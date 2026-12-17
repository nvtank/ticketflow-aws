'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { stageTelemetry, useStageStore } from '@/lib/lenis';
import { hasWebGLSupport, WebGLErrorBoundary } from '@/three/Stage';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import {
  generateTicketSerial,
  resolveTicketVisuals,
  type ConcertTicketConcert,
  type ConcertTicketSeat,
  type TicketTemplateId,
} from '@/components/ticket/ticketTemplates';

const subscribeNoop = () => () => {};

const foilVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const foilFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccent;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  vec3 iridescent(float t) {
    return 0.55 + 0.45 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  void main() {
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), viewDir), 0.0), 2.2);
    float stripe = sin((vUv.x * 5.0 + vUv.y * 3.0) - uTime * 1.4) * 0.5 + 0.5;
    vec3 col = mix(uAccent, iridescent(fresnel * 1.6 + vUv.x * 0.7 + uTime * 0.08), 0.7);
    float alpha = (fresnel * 0.42 + stripe * 0.14) * uIntensity;
    gl_FragColor = vec4(col, alpha);
  }
`;

function drawTicketCanvasTexture(
  concert: ConcertTicketConcert,
  seat: ConcertTicketSeat | undefined,
  variant: TicketTemplateId,
  imageEl: HTMLImageElement | null,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 560;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const { accent, preset } = resolveTicketVisuals(concert, variant);
  const serial = generateTicketSerial(concert.id, undefined, concert.startsAt, seat?.seatCode);

  // Paper base
  if (variant === 'festival-holo') {
    const grad = ctx.createLinearGradient(0, 0, 1280, 560);
    grad.addColorStop(0, '#FAF7F0');
    grad.addColorStop(0.5, '#EDE7FF');
    grad.addColorStop(1, '#FFEEE2');
    ctx.fillStyle = grad;
  } else if (variant === 'poster-cut') {
    ctx.fillStyle = '#181615';
  } else if (variant === 'swiss-minimal') {
    ctx.fillStyle = '#FAF8F3';
  } else {
    ctx.fillStyle = '#F6F1E7';
  }
  ctx.fillRect(0, 0, 1280, 560);

  // Stub background (right 28%)
  const seamX = 930;
  ctx.fillStyle = variant === 'classic-offset' ? '#ECE5D6' : '#F3EEE4';
  ctx.fillRect(seamX, 0, 1280 - seamX, 560);

  // Poster-cut full bleed background
  if (variant === 'poster-cut' && imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, seamX, 560);
    ctx.clip();
    const scale = Math.max(seamX / imageEl.naturalWidth, 560 / imageEl.naturalHeight);
    const dw = imageEl.naturalWidth * scale;
    const dh = imageEl.naturalHeight * scale;
    ctx.drawImage(imageEl, (seamX - dw) / 2, (560 - dh) * 0.25, dw, dh);
    const scrim = ctx.createLinearGradient(0, 0, seamX, 0);
    scrim.addColorStop(0, 'rgba(18,17,16,0.88)');
    scrim.addColorStop(0.65, 'rgba(18,17,16,0.58)');
    scrim.addColorStop(1, 'rgba(18,17,16,0.35)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, seamX, 560);
    ctx.restore();
  }

  // Swiss minimal grid
  if (variant === 'swiss-minimal') {
    ctx.strokeStyle = 'rgba(18,17,16,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < seamX; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 560);
      ctx.stroke();
    }
    for (let y = 0; y < 560; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(seamX, y);
      ctx.stroke();
    }
  }

  // Left accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 18, 560);

  // Portrait artwork card for non-full-bleed templates
  let textStartX = 56;
  if (variant !== 'poster-cut') {
    const imgX = 48;
    const imgY = 48;
    const imgW = 280;
    const imgH = 464;
    ctx.fillStyle = '#E2DACB';
    ctx.fillRect(imgX, imgY, imgW, imgH);
    if (imageEl && imageEl.complete && imageEl.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(imgX, imgY, imgW, imgH);
      ctx.clip();
      const scale = Math.max(imgW / imageEl.naturalWidth, imgH / imageEl.naturalHeight);
      const dw = imageEl.naturalWidth * scale;
      const dh = imageEl.naturalHeight * scale;
      ctx.drawImage(imageEl, imgX + (imgW - dw) / 2, imgY + (imgH - dh) * 0.25, dw, dh);
      if (preset.duotoneArtwork) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = `${accent}44`;
        ctx.fillRect(imgX, imgY, imgW, imgH);
      }
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(18,17,16,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(imgX, imgY, imgW, imgH);
    textStartX = 364;
  }

  // Main Typography
  const isDarkBody = variant === 'poster-cut';
  ctx.fillStyle = isDarkBody ? '#E9FF5B' : accent;
  ctx.font = '700 20px monospace';
  ctx.fillText('TICKFLOW / DAYLIGHT STAGE · ADMIT ONE', textStartX, 86);

  ctx.fillStyle = isDarkBody ? '#FAF7F0' : '#121110';
  ctx.font = '700 58px Georgia, serif';
  const words = (concert.title || 'Daylight Concert').split(' ');
  let line = '';
  let y = 170;
  const maxW = seamX - textStartX - 38;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, textStartX, y);
      line = w;
      y += 68;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, textStartX, y);

  ctx.fillStyle = isDarkBody ? '#D8D2C7' : '#5B5650';
  ctx.font = '600 24px monospace';
  ctx.fillText((concert.artist || 'LIVE SHOWCASE 2026').toUpperCase(), textStartX, y + 48);

  // Dashed info divider
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = isDarkBody ? 'rgba(255,255,255,0.28)' : 'rgba(18,17,16,0.22)';
  ctx.beginPath();
  ctx.moveTo(textStartX, 392);
  ctx.lineTo(seamX - 36, 392);
  ctx.stroke();
  ctx.restore();

  const d = new Date(concert.startsAt);
  const dateStr = Number.isNaN(d.getTime())
    ? '12.12.2026'
    : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  ctx.fillStyle = isDarkBody ? '#FAF7F0' : '#121110';
  ctx.font = '700 24px monospace';
  ctx.fillText(`${dateStr}  ·  ${concert.venueName || 'HÀ NỘI'}`, textStartX, 444);
  ctx.fillStyle = isDarkBody ? '#D8D2C7' : '#5B5650';
  ctx.font = '500 20px monospace';
  ctx.fillText(`${concert.city || 'VIỆT NAM'}  ·  ${seat?.tier || 'VIP PASS'}`, textStartX, 488);

  // Perforation dots down the seam
  ctx.fillStyle = '#F5F1EA';
  for (let py = 24; py < 540; py += 26) {
    ctx.beginPath();
    ctx.arc(seamX, py, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Top & bottom notches
  ctx.beginPath();
  ctx.arc(seamX, 0, 22, 0, Math.PI * 2);
  ctx.arc(seamX, 560, 22, 0, Math.PI * 2);
  ctx.fill();

  // Right Stub
  ctx.fillStyle = '#5B5650';
  ctx.font = '700 18px monospace';
  ctx.fillText((seat?.section || 'VIP FLOOR').toUpperCase(), seamX + 36, 86);

  ctx.fillStyle = accent;
  ctx.font = '800 84px monospace';
  ctx.fillText(seat?.seatCode || 'A17', seamX + 36, 186);

  ctx.fillStyle = '#121110';
  ctx.font = '600 20px monospace';
  ctx.fillText(`HÀNG ${seat?.row || 'A'} · ${seat?.gate || 'CỔNG 02'}`, seamX + 36, 232);

  // Crisp barcode graphic on stub
  ctx.fillStyle = '#121110';
  let bx = seamX + 36;
  for (let i = 0; i < 42; i += 1) {
    const bw = ((i * 17 + serial.charCodeAt(i % serial.length)) % 3) * 2 + 2;
    if (i % 2 === 0 && bx + bw < 1244) {
      ctx.fillRect(bx, 370, bw, 96);
    }
    bx += bw + 3;
  }

  ctx.fillStyle = '#5B5650';
  ctx.font = '600 17px monospace';
  ctx.fillText(serial, seamX + 36, 502);

  return canvas;
}

function TicketSlabMesh({
  concert,
  seat,
  variant,
  dragRotation,
}: {
  concert: ConcertTicketConcert;
  seat?: ConcertTicketSeat;
  variant: TicketTemplateId;
  dragRotation: React.RefObject<{ x: number; y: number }>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const foilMeshRef = useRef<THREE.Mesh>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const { artworkSrc, accent, preset } = resolveTicketVisuals(concert, variant);

  useEffect(() => {
    let active = true;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (active) setLoadedImg(img);
    };
    img.src = artworkSrc;
    return () => {
      active = false;
    };
  }, [artworkSrc]);

  const frontTexture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = drawTicketCanvasTexture(concert, seat, variant, loadedImg);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }, [concert, seat, variant, loadedImg]);

  useEffect(() => {
    return () => {
      frontTexture?.dispose();
    };
  }, [frontTexture]);

  const foilUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color(accent) },
      uIntensity: { value: preset.showHolo ? 0.95 : 0.25 },
    }),
    [accent, preset.showHolo],
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const group = groupRef.current;
    if (group) {
      const visible = state.viewport.getCurrentViewport(state.camera);
      group.scale.setScalar(Math.min(visible.width / 5.45, visible.height / 3.25));
      const targetY = stageTelemetry.pointerX * 0.42 + (dragRotation.current?.y ?? 0);
      const targetX = -stageTelemetry.pointerY * 0.24 + (dragRotation.current?.x ?? 0);
      const easeRate = 1 - Math.exp(-5.5 * dt);
      group.rotation.y += (targetY - group.rotation.y) * easeRate;
      group.rotation.x += (targetX - group.rotation.x) * easeRate;
      group.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.09;
    }

    const foilMat = foilMeshRef.current?.material as THREE.ShaderMaterial | undefined;
    if (foilMat?.uniforms.uTime) {
      foilMat.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  const width = 4.6;
  const height = 2.02;
  const depth = 0.06;

  return (
    <group ref={groupRef}>
      {/* Physical paper ticket slab with subtle thickness */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial attach="material-0" color="#E5DEC9" roughness={0.9} />
        <meshStandardMaterial attach="material-1" color={accent} roughness={0.75} />
        <meshStandardMaterial attach="material-2" color="#EDE6D6" roughness={0.9} />
        <meshStandardMaterial attach="material-3" color="#E5DEC9" roughness={0.9} />
        <meshStandardMaterial
          attach="material-4"
          map={frontTexture}
          roughness={0.82}
          metalness={preset.showHolo ? 0.18 : 0.04}
        />
        <meshStandardMaterial attach="material-5" color="#ECE6DB" roughness={0.88} />
      </mesh>

      {/* Iridescent foil shimmer shader skin */}
      <mesh ref={foilMeshRef} position={[0, 0, depth / 2 + 0.004]}>
        <planeGeometry args={[width, height]} />
        <shaderMaterial
          vertexShader={foilVertexShader}
          fragmentShader={foilFragmentShader}
          uniforms={foilUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

export function Ticket3DView({
  concert,
  seat,
  variant = 'classic-offset',
  className = 'h-[360px] w-full sm:h-[420px]',
}: {
  concert: ConcertTicketConcert;
  seat?: ConcertTicketSeat;
  variant?: TicketTemplateId;
  className?: string;
}) {
  const reducedMotion = useStageStore((s) => s.reducedMotion);
  const webglReady = useSyncExternalStore(subscribeNoop, hasWebGLSupport, () => false);
  const dragRot = useRef({ x: 0, y: 0 });
  const dragging = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  const fallback = (
    <div className="space-y-3">
      <ConcertTicket concert={concert} seat={seat} variant={variant} interactive showActions />
      <p className="ds-mono text-center text-ink-soft">
        CHẾ ĐỘ VÉ TƯƠNG TÁC 3D CSS (THIẾT BỊ ĐANG TẮT WEBGL HOẶC GIẢM CHUYỂN ĐỘNG)
      </p>
    </div>
  );
  if (reducedMotion || !webglReady) return fallback;

  return (
    <WebGLErrorBoundary fallback={fallback}>
      <div
        data-cursor="drag"
        data-cursor-label="XOAY 3D"
        className={`relative touch-pan-y select-none ${className}`}
        onPointerDown={(e) => {
          dragging.current = { active: true, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragging.current.active) return;
          const dx = e.clientX - dragging.current.x;
          const dy = e.clientY - dragging.current.y;
          dragging.current.x = e.clientX;
          dragging.current.y = e.clientY;
          dragRot.current.y += dx * 0.01;
          dragRot.current.x = Math.max(-0.7, Math.min(0.7, dragRot.current.x + dy * 0.008));
        }}
        onPointerUp={() => {
          dragging.current.active = false;
        }}
        onPointerCancel={() => {
          dragging.current.active = false;
        }}
      >
        <Canvas className="size-full">
          <PerspectiveCamera makeDefault position={[0, 0, 5.6]} fov={38} />
          <ambientLight intensity={1.15} color="#FFFBF4" />
          <directionalLight position={[4, 5, 6]} intensity={1.1} color="#FFF6E8" />
          <pointLight position={[-4, -2, 4]} intensity={0.6} color="#FFE4D6" />
          <TicketSlabMesh concert={concert} seat={seat} variant={variant} dragRotation={dragRot} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
