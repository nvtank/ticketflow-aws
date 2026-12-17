'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, ArrowRight, Bell } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import { gsap } from '@/lib/gsap';
import { prefersReducedMotion } from '@/lib/motion';
import { STAGE_IMAGES } from '@/lib/images';
import { cn } from '@/lib/utils';
import { usePublicNavigation } from './usePublicNavigation';
import { StageLink } from './TicketTransition';
import styles from './navigation.module.css';

interface MenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspace: boolean;
}

export function MenuOverlay({ open, onOpenChange, workspace }: MenuProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Trigger
        data-cursor="magnet"
        type="button"
        aria-label={open ? 'Đóng menu' : 'Mở menu'}
        className={cn(styles.toggle, workspace && styles.workspaceToggle)}
      >
        <span />
        <span />
      </Dialog.Trigger>
      <Dialog.Content aria-describedby={undefined} data-lenis-prevent className={styles.panel}>
        <Dialog.Title className="sr-only">Điều hướng TickFlow</Dialog.Title>
        <MenuPanel close={() => onOpenChange(false)} />
      </Dialog.Content>
    </Dialog.Root>
  );
}

function MenuPanel({ close }: { close: () => void }) {
  const pathname = usePathname();
  const { menu, account, user } = usePublicNavigation();
  const [selected, setSelected] = useState(0);
  const item = menu[selected] ?? menu[0]!;
  const photo = STAGE_IMAGES.menuPreviews[item.href] ?? STAGE_IMAGES.hero;
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.from('[data-menu-link]', {
        y: 14,
        opacity: 0,
        stagger: 0.038,
        duration: 0.44,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    },
    { scope: ref },
  );

  return (
    <div ref={ref}>
      <div className={styles.columns}>
        <nav aria-label="Điều hướng toàn trang" className={styles.destinations}>
          {menu.map((entry, i) => (
            <StageLink
              key={entry.href}
              href={entry.href}
              data-menu-link=""
              onMouseEnter={() => setSelected(i)}
              onFocus={() => setSelected(i)}
              onClick={close}
              aria-current={
                pathname === entry.href || pathname.startsWith(entry.href + '/')
                  ? 'page'
                  : undefined
              }
              data-selected={item.href === entry.href}
            >
              <small aria-hidden>{String(i + 1).padStart(2, '0')}</small>
              {entry.label}
              <ArrowUpRight size={20} aria-hidden />
            </StageLink>
          ))}
        </nav>
        <div className={styles.preview} aria-hidden>
          <Image key={photo.src} src={photo.src} fill sizes="210px" unoptimized alt="" />
          <span>{item.subtitle}</span>
        </div>
      </div>
      <div className={styles.shortcuts}>
        <StageLink href={account.href} onClick={close}>
          {account.label} <ArrowRight size={16} />
        </StageLink>
        {user ? (
          <StageLink href="/notifications" onClick={close}>
            <Bell size={15} />
            Thông báo
          </StageLink>
        ) : (
          <StageLink href="/register" onClick={close}>
            Đăng ký <ArrowUpRight size={15} />
          </StageLink>
        )}
      </div>
    </div>
  );
}
