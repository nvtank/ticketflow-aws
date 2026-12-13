import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion/reveal';
import { findManifestImage } from '@/lib/images';
import { SectionLabel, WorldLink } from './primitives';

export function EditorialHero({
  eyebrow,
  title,
  description,
  image,
  alt,
  action,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  description: string;
  image: string;
  alt: string;
  action?: { href: string; label: string };
  children?: ReactNode;
}) {
  const manifestImg = findManifestImage(image);

  return (
    <section className="editorial-hero">
      <div className="stage-container editorial-hero-grid">
        <Reveal>
          <nav
            aria-label="Đường dẫn"
            className="ds-mono mb-5 flex items-center gap-2 text-ink-soft"
          >
            <Link href="/" className="hover:text-accent">
              Trang chủ
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-ink">{eyebrow}</span>
          </nav>
          <SectionLabel>{eyebrow}</SectionLabel>
          <h1>{title}</h1>
          <p>{description}</p>
          {action && (
            <div className="mt-7">
              <WorldLink href={action.href}>{action.label}</WorldLink>
            </div>
          )}
          {children}
        </Reveal>

        <Reveal className="editorial-hero-media">
          <Image
            src={manifestImg?.src ?? image}
            alt={alt}
            fill
            priority
            fetchPriority="high"
            placeholder={manifestImg?.blurDataURL ? 'blur' : 'empty'}
            blurDataURL={manifestImg?.blurDataURL}
            sizes="(min-width: 1024px) 42vw, 96vw"
            className="object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/55 via-transparent to-transparent" />
          <span className="ds-mono absolute bottom-4 left-4 rounded-md bg-paper/92 px-3 py-1 text-ink">
            TICKFLOW / DAYLIGHT STAGE
          </span>
        </Reveal>
      </div>
    </section>
  );
}
