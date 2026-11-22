'use client';

import Image from 'next/image';
import { useRef } from 'react';
import { useGSAP } from '@gsap/react';
import { gsap, registerGsapPlugins } from '@/lib/gsap';
import { dur, ease, prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface ImageRevealProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  blurDataURL?: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  objectPosition?: string;
  curtain?: 'center' | 'bottom';
  unoptimized?: boolean;
}

export function ImageReveal({
  src,
  alt,
  width,
  height,
  blurDataURL,
  sizes,
  priority = false,
  className,
  imgClassName,
  objectPosition = '50% 50%',
  curtain = 'bottom',
  unoptimized = false,
}: ImageRevealProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const wrap = wrapRef.current;
      const media = mediaRef.current;
      if (!wrap || !media || prefersReducedMotion()) return;
      registerGsapPlugins();

      const fromClip =
        curtain === 'center' ? 'inset(0% 18% 0% 18%)' : 'inset(14% 0% 0% 0%)';

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: wrap,
          start: 'top 86%',
          once: true,
        },
      });

      tl.fromTo(
        wrap,
        { clipPath: fromClip },
        {
          clipPath: 'inset(0% 0% 0% 0%)',
          duration: dur.lg,
          ease: ease.out,
          clearProps: 'clipPath',
        },
        0,
      ).fromTo(
        media,
        { scale: 1.18 },
        {
          scale: 1,
          duration: dur.lg,
          ease: ease.out,
          clearProps: 'transform',
        },
        0,
      );
    },
    { scope: wrapRef, dependencies: [curtain] },
  );

  return (
    <div
      ref={wrapRef}
      data-cursor-image
      className={cn('relative overflow-hidden bg-paper-2', className)}
    >
      <div ref={mediaRef} className="size-full">
        <Image
          src={src}
          alt={alt}
          width={width}
          height={height}
          sizes={sizes}
          priority={priority}
          fetchPriority={priority ? 'high' : undefined}
          loading={priority ? 'eager' : 'lazy'}
          placeholder={blurDataURL ? 'blur' : 'empty'}
          blurDataURL={blurDataURL}
          unoptimized={unoptimized}
          style={{ objectPosition }}
          className={cn('size-full object-cover', imgClassName)}
        />
      </div>
    </div>
  );
}
