'use client';

import { useRef } from 'react';
import { Encore } from './Encore';
import { ArrowUp, ArrowUpRight } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap } from '@/lib/gsap';
import { scrollToTarget } from '@/lib/lenis';
import { repositoryUrl } from '@/lib/site';
import { usePublicNavigation } from '@/components/nav/usePublicNavigation';
import { StageLink } from '@/components/nav/TicketTransition';
import { useSectionTheme } from '@/hooks/useSectionTheme';

export function Footer() {
  const ref = useRef<HTMLElement>(null);
  const { user, account, tickets, workspaceAction } = usePublicNavigation();
  useSectionTheme(ref, { code: 'TF', label: 'HẠ MÀN', navTheme: 'dark', ribbonMode: 'footer' });
  const columns = [
    {
      title: 'Khám phá',
      links: [
        { href: '/events', label: 'Tất cả concert' },
        { href: '/artists', label: 'Nghệ sĩ' },
        { href: '/community', label: 'Cộng đồng' },
        { href: '/guide', label: 'Hướng dẫn đặt vé' },
      ],
    },
    {
      title: 'Tài khoản',
      links: [
        account,
        ...(tickets ? [tickets] : []),
        ...(workspaceAction ? [workspaceAction] : []),
        user
          ? { href: '/notifications', label: 'Thông báo' }
          : { href: '/register', label: 'Đăng ký' },
      ],
    },
    {
      title: 'TickFlow',
      links: [
        { href: '/about', label: 'Giới thiệu' },
        { href: '/contributors', label: 'Đội ngũ' },
        { href: '/system', label: 'Trạng thái hệ thống' },
        { href: '/guide#faq', label: 'Trợ giúp' },
      ],
    },
  ];
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.encore-key', {
          yPercent: 52,
          opacity: 0,
          rotate: 10,
          stagger: 0.055,
          duration: 0.8,
          ease: 'power4.out',
          scrollTrigger: { trigger: '.encore-keys', start: 'top 96%', once: true },
          clearProps: 'transform,opacity',
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return (
    <footer id="story-end" ref={ref} className="story-end">
      <Encore />
      <div className="end-grid">
        {columns.map((column) => (
          <div key={column.title}>
            <h3>{column.title}</h3>
            {column.links.map((link) => (
              <StageLink key={link.href} href={link.href}>
                {link.label}
                <ArrowUpRight size={15} />
              </StageLink>
            ))}
          </div>
        ))}
        <div className="end-dock">
          <button onClick={() => scrollToTarget(0, 0)}>
            Về đầu trang <ArrowUp size={17} />
          </button>
          <div aria-hidden="true" data-pass-dock="" />
        </div>
      </div>
      <div className="end-credits">
        <span>© {new Date().getFullYear()} TickFlow</span>
        <span>Live in Việt Nam</span>
        <a href={repositoryUrl} rel="noopener noreferrer" target="_blank">
          Mã nguồn ↗
        </a>
      </div>
    </footer>
  );
}
