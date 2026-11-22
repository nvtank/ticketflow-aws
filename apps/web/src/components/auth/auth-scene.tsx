import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { STAGE_IMAGES } from '@/lib/images';

export function AuthScene({ children }: { children: React.ReactNode }) {
  const poster = STAGE_IMAGES.featuredConcerts[0]!;
  return (
    <div className="stage-container grid gap-8 py-10 md:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
      <div className="relative hidden min-h-[620px] flex-col justify-between overflow-hidden rounded-[22px] border border-ink/20 bg-paper-2 p-8 lg:flex">
        <div className="relative flex-1 overflow-hidden rounded-[14px] border border-ink/15">
          <Image
            src={poster.src}
            alt={poster.alt}
            fill
            priority
            placeholder="blur"
            blurDataURL={poster.blurDataURL}
            sizes="45vw"
            className="object-cover object-[50%_20%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />
          <span className="absolute top-5 left-5 inline-flex items-center gap-1.5 rounded-full bg-paper/92 px-3 py-1 font-mono text-[10px] font-bold tracking-[0.14em] text-ink uppercase">
            <Sparkles className="size-3 text-accent" />
            DAYLIGHT STAGE PASS
          </span>
          <div className="absolute right-6 bottom-6 left-6 text-paper">
            <p className="font-mono text-[10px] font-bold tracking-[0.16em] text-highlight uppercase">
              A TICKET TO YOUR NEXT STORY
            </p>
            <p className="mt-3 font-display text-4xl leading-[1.04] font-semibold tracking-tight">
              Bạn thuộc về những khoảnh khắc{' '}
              <span className="italic text-highlight">đáng nhớ.</span>
            </p>
            <p className="mt-3 max-w-md text-sm leading-6 text-paper/80">
              Một tài khoản để lưu trọn bộ sưu tập vé offset, quản lý đặt ghế thời gian thực và
              tạo đêm diễn của riêng bạn.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-dashed border-ink/20 pt-4">
          <span className="ds-mono text-ink-soft">TIKFLOW · OFFSET EDITION 2026</span>
          <Link href="/about" className="text-link">
            Tìm hiểu về TikFlow
            <ArrowUpRight className="size-4" />
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-center">{children}</div>
    </div>
  );
}
