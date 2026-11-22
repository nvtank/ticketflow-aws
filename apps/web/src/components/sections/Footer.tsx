'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { gsap } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { repositoryUrl } from '@/lib/site';
import { StageLink } from '@/components/nav/TicketTransition';

const WORDMARK = 'TIKFLOW'.split('');

export function Footer() {
  const [visitInfo, setVisitInfo] = useState({ date: '22.11.2026', time: '20:00', serial: 'DS-GUEST-0842' });

  useEffect(() => {
    const now = new Date();
    const date = now.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const time = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const serial = `DS-${now.getFullYear()}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const timer = window.setTimeout(() => setVisitInfo({ date, time, serial }), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const bounceLetter = (el: HTMLElement) => {
    if (prefersReducedMotion()) return;
    gsap.fromTo(
      el,
      { y: 0, color: 'var(--ink)' },
      {
        y: -22,
        color: 'var(--accent)',
        duration: 0.24,
        ease: 'power2.out',
        yoyo: true,
        repeat: 1,
        overwrite: 'auto',
      },
    );
  };

  return (
    <footer className="relative z-10 overflow-hidden border-t border-dashed border-ink/25 bg-paper-2 pt-16 pb-10 text-ink">
      <div className="stage-container">
        {/* Top grid: Navigation columns + Personalized Souvenir Visit Ticket */}
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <p className="ds-mono text-accent">KHÁM PHÁ</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <StageLink href="/events" className="hover:text-accent">
                    Tất cả Concert
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/artists" className="hover:text-accent">
                    Đội hình Nghệ sĩ
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/community" className="hover:text-accent">
                    Cộng đồng
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/guide" className="hover:text-accent">
                    Hướng dẫn đặt vé
                  </StageLink>
                </li>
              </ul>
            </div>

            <div>
              <p className="ds-mono text-accent">TÀI KHOẢN & VÉ</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <StageLink href="/my-tickets" className="hover:text-accent">
                    Vé của tôi
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/organizer/events/new" className="hover:text-accent">
                    Tạo concert mới
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/organizer" className="hover:text-accent">
                    Không gian tổ chức
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/profile" className="hover:text-accent">
                    Hồ sơ & Đơn hàng
                  </StageLink>
                </li>
              </ul>
            </div>

            <div>
              <p className="ds-mono text-accent">NỀN TẢNG</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <StageLink href="/about" className="hover:text-accent">
                    Về TikFlow
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/contributors" className="hover:text-accent">
                    Đội ngũ phát triển
                  </StageLink>
                </li>
                <li>
                  <StageLink href="/system" className="hover:text-accent">
                    Trạng thái hệ thống
                  </StageLink>
                </li>
                <li>
                  <a
                    href={repositoryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-accent"
                  >
                    GitHub <ArrowUpRight className="size-3.5" />
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Personalized "Vé lưu niệm" stamped with visitor's live timestamp */}
          <div className="lg:col-span-5">
            <div className="relative flex overflow-hidden rounded-[14px] border border-dashed border-ink/30 bg-paper p-5 shadow-xs">
              <div className="flex-1 pr-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.14em] text-accent uppercase">
                  <Sparkles className="size-3" /> VÉ LƯU NIỆM GHÉ THĂM
                </span>
                <p className="mt-1.5 font-display text-xl font-semibold text-ink">
                  Daylight Stage Visitor Pass
                </p>
                <p className="mt-2 font-mono text-[11px] text-ink-soft">
                  NGÀY: <strong className="text-ink">{visitInfo.date}</strong> · GIỜ:{' '}
                  <strong className="text-ink">{visitInfo.time}</strong>
                </p>
                <p className="mt-1 font-mono text-[10px] text-ink-soft">
                  SERIAL: {visitInfo.serial} · SEAT: FRONT ROW
                </p>
              </div>
              <div className="ds-perf-rule-v mx-1" aria-hidden="true" />
              <div className="flex w-20 flex-col items-center justify-between pl-3 text-center">
                <span className="rounded bg-highlight px-2 py-0.5 font-mono text-[9px] font-extrabold text-ink">
                  GUEST
                </span>
                <span className="font-display text-2xl font-bold text-accent">✦</span>
                <Link
                  href="/events"
                  className="font-mono text-[9px] font-bold text-ink underline hover:text-accent"
                >
                  ĐẶT VÉ ↗
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Full-bleed interactive bouncing wordmark + Light Ribbon converged dot */}
        <div className="mt-14 border-t border-dashed border-ink/20 pt-8">
          <div className="flex items-baseline justify-between gap-2 select-none">
            <div
              aria-label="TikFlow"
              className="flex flex-1 items-baseline justify-between font-display text-[clamp(3.4rem,16.5vw,16rem)] font-bold leading-[0.86] tracking-[-0.045em] text-ink"
            >
              {WORDMARK.map((char, idx) => (
                <span
                  key={`${char}-${idx}`}
                  onMouseEnter={(e) => bounceLetter(e.currentTarget)}
                  className="inline-block cursor-default will-change-transform"
                >
                  {char}
                </span>
              ))}
            </div>
            {/* Converged Light Ribbon glowing dot resting right next to the logo */}
            <span
              aria-hidden="true"
              className="mb-2 inline-block size-[clamp(14px,2.4vw,32px)] shrink-0 rounded-full bg-accent shadow-[0_0_24px_var(--accent)]"
            />
          </div>
        </div>

        {/* Bottom legal strip */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-5 font-mono text-[11px] text-ink-soft">
          <span>© {new Date().getFullYear()} TIKFLOW · DAYLIGHT STAGE EDITION</span>
          <div className="flex flex-wrap gap-5">
            <Link href="/guide#faq" className="hover:text-ink">
              Trợ giúp & FAQ
            </Link>
            <Link href="/contributors" className="hover:text-ink">
              Đội ngũ
            </Link>
            <a href={repositoryUrl} target="_blank" rel="noopener noreferrer" className="hover:text-ink">
              Mã nguồn ↗
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
