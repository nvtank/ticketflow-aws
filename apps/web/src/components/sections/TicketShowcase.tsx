'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, Box, Layers, Shuffle, Check, RotateCcw } from 'lucide-react';
import Image from 'next/image';
import type { CSSProperties } from 'react';
import { STAGE_PALETTE } from '@/lib/colors';
import { scrollToTarget, useStageStore } from '@/lib/lenis';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import styles from './studio.module.css';
import { ConcertTicket } from '@/components/ticket/ConcertTicket';
import {
  TICKET_TEMPLATE_LIST,
  type ConcertTicketConcert,
} from '@/components/ticket/ticketTemplates';
import { Ticket3DView } from '@/three/Ticket3D/Ticket3DView';
import { usePublicNavigation } from '@/components/nav/usePublicNavigation';
import { StageLink } from '@/components/nav/TicketTransition';
import { usePass, passArtwork, initialPrint } from './pass-state';
import { useSeatPreview } from './seat-preview';

function another(current: number, total: number) {
  return (current + 1 + Math.floor(Math.random() * (total - 1))) % total;
}

export function TicketShowcase() {
  const { create } = usePublicNavigation();
  const sectionRef = useRef<HTMLElement>(null);
  const sampleSeat = useSeatPreview((s) => s.zone);
  const { title, template, artwork: artworkIdx, color: accent } = usePass();
  const [spatial, setSpatial] = useState(false);

  useSectionTheme(sectionRef, {
    code: 'SEC.05',
    label: 'TẤM VÉ',
    navTheme: 'light',
    ribbonMode: 'ticket',
  });

  const artwork = passArtwork[artworkIdx]!;

  const sampleConcert: ConcertTicketConcert = {
    id: 'ds-showcase-2026',
    slug: 'anh-sang-ban-ngay-ha-noi',
    title: title.trim() || 'Ánh Sáng Ban Ngày Live',
    artist: 'Soobin Hoàng Sơn · Vũ Cát Tường',
    category: 'MUSIC',
    startsAt: '2026-12-12T19:30:00+07:00',
    venueName: 'Cung Điền Kinh Mỹ Đình',
    city: 'Hà Nội',
    address: 'Đường Trần Hữu Dực, Nam Từ Liêm, Hà Nội',
    coverUrl: artwork.src,
    accentColor: accent,
  };

  const handleAccentSelect = (hex: string) => {
    usePass.setState({ color: hex });
    useStageStore.getState().setAccentColor(hex);
  };

  const mixPrint = () => {
    const index = TICKET_TEMPLATE_LIST.findIndex((t) => t.id === template);
    const n = STAGE_PALETTE.findIndex((c) => c === accent);
    handleAccentSelect(STAGE_PALETTE[another(n, STAGE_PALETTE.length)]!);
    usePass.setState({
      template: TICKET_TEMPLATE_LIST[another(index, TICKET_TEMPLATE_LIST.length)]!.id,
      artwork: another(artworkIdx, passArtwork.length),
    });
  };
  return (
    <section
      id="ticket-showcase"
      className={styles.studio}
      ref={sectionRef}
      style={{ '--printing': accent } as CSSProperties}
    >
      <div className={styles.heading}>
        <div>
          <p className="story-kicker">05 &nbsp; / &nbsp; Xưởng in vé</p>
          <h2 className="story-title">
            Tự tay <em>thiết kế vé.</em>
          </h2>
        </div>
        <div className={styles.tools} data-print-tools="">
          <button
            aria-label="Đặt lại mẫu vé"
            title="Đặt lại mẫu vé"
            onClick={() => {
              usePass.setState(initialPrint);
              handleAccentSelect(initialPrint.color);
              setSpatial(false);
            }}
          >
            <RotateCcw size={18} />
          </button>
          <button onClick={mixPrint}>
            <Shuffle size={18} /> Phối ngẫu nhiên
          </button>
        </div>
      </div>
      <div className={styles.desk} data-print-desk="">
        <div className={styles.proof}>
          <div className={styles.toolbar}>
            <div role="group" aria-label="Chế độ xem vé">
              <button aria-pressed={!spatial} onClick={() => setSpatial(false)}>
                <Layers size={16} /> Xé / Lật
              </button>
              <button aria-pressed={spatial} onClick={() => setSpatial(true)}>
                <Box size={16} /> Xoay 3D
              </button>
            </div>
            <button onClick={() => scrollToTarget('#seat-views', 0)}>
              Đổi ghế {sampleSeat.seatCode} <ArrowUpRight size={14} />
            </button>
          </div>
          <div className={styles.paper} key={template + spatial}>
            {spatial ? (
              <Ticket3DView
                concert={sampleConcert}
                seat={sampleSeat}
                variant={template}
                className="h-[260px] w-full sm:h-[390px]"
              />
            ) : (
              <ConcertTicket
                concert={sampleConcert}
                seat={sampleSeat}
                variant={template}
                interactive
                tearable
                showActions
              />
            )}
          </div>
          <div className={styles.caption}>
            <span>
              Vé mẫu · {sampleSeat.section} / {sampleSeat.seatCode}
            </span>
            <span>{spatial ? 'Kéo để xoay' : 'Kéo cuống để xé'}</span>
          </div>
        </div>
        <div className={styles.controls}>
          <label>
            Tên concert
            <input
              value={title}
              placeholder="Ánh Sáng Ban Ngày Live"
              maxLength={36}
              onChange={(e) => usePass.setState({ title: e.target.value })}
            />
          </label>
          <fieldset>
            <legend>Kiểu in</legend>
            <div className={styles.presets}>
              {TICKET_TEMPLATE_LIST.map((p, i) => (
                <button
                  key={p.id}
                  aria-pressed={template === p.id}
                  title={p.tagline}
                  onClick={() => usePass.setState({ template: p.id })}
                >
                  <span
                    className={styles.sample}
                    style={{ background: p.paperBg, color: p.inkColor }}
                  >
                    {p.fullBleedArtwork && <Image alt="" fill unoptimized src={artwork.src} />}
                    <b>0{i + 1}</b>
                    <i />
                  </span>
                  {p.name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Màu mực</legend>
            <div className={styles.inks}>
              {STAGE_PALETTE.map((hex) => (
                <button
                  key={hex}
                  aria-label={'Chọn màu ánh sáng ' + hex}
                  style={{ backgroundColor: hex }}
                  aria-pressed={accent === hex}
                  onClick={() => handleAccentSelect(hex)}
                >
                  {accent === hex && <Check size={18} />}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Ảnh bìa</legend>
            <div className={styles.photos}>
              {passArtwork.map((entry, i) => (
                <button
                  key={entry.src}
                  aria-pressed={artworkIdx === i}
                  onClick={() => usePass.setState({ artwork: i })}
                  title={entry.alt}
                >
                  <Image alt={entry.alt} fill unoptimized src={entry.src} />
                </button>
              ))}
            </div>
          </fieldset>
          <StageLink href={create?.href ?? '/events'} className={styles.find}>
            {create ? 'Tạo concert' : 'Tìm concert để đặt vé'}
            <ArrowUpRight />
          </StageLink>
        </div>
      </div>
    </section>
  );
}
