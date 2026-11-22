import { DEFAULT_ACCENT, ensurePaperContrast, readableInkOn } from '@/lib/colors';
import { getConcertPortrait, hashString } from '@/lib/images';

export type TicketTemplateId =
  | 'classic-offset'
  | 'festival-holo'
  | 'swiss-minimal'
  | 'poster-cut';

export interface TicketTemplatePreset {
  id: TicketTemplateId;
  name: string;
  tagline: string;
  paperBg: string;
  stubBg: string;
  inkColor: string;
  mutedColor: string;
  borderStyle: 'solid' | 'dashed' | 'double';
  showHolo: boolean;
  fullBleedArtwork: boolean;
  duotoneArtwork: boolean;
  swissGrid: boolean;
}

export const TICKET_TEMPLATES: Record<TicketTemplateId, TicketTemplatePreset> = {
  'classic-offset': {
    id: 'classic-offset',
    name: 'Classic Offset',
    tagline: 'Giấy kem in typo, mực đen sắc nét & viền răng cưa cổ điển',
    paperBg: '#F6F1E7',
    stubBg: '#ECE5D6',
    inkColor: '#121110',
    mutedColor: '#5B5650',
    borderStyle: 'dashed',
    showHolo: false,
    fullBleedArtwork: false,
    duotoneArtwork: true,
    swissGrid: false,
  },
  'festival-holo': {
    id: 'festival-holo',
    name: 'Festival Holo',
    tagline: 'Nền sáng chuyển sắc cùng lớp foil hologram ánh cầu vồng',
    paperBg: 'linear-gradient(135deg, #FAF7F0 0%, #EFE9FF 52%, #FFF1E6 100%)',
    stubBg: 'linear-gradient(180deg, #F3EEFA 0%, #FAF4E8 100%)',
    inkColor: '#121110',
    mutedColor: '#4E4A56',
    borderStyle: 'solid',
    showHolo: true,
    fullBleedArtwork: false,
    duotoneArtwork: false,
    swissGrid: false,
  },
  'swiss-minimal': {
    id: 'swiss-minimal',
    name: 'Swiss Minimal',
    tagline: 'Lưới kiến trúc chặt chẽ, chữ hiển thị lớn & nhiều khoảng trắng',
    paperBg: '#FAF8F3',
    stubBg: '#F2EFE8',
    inkColor: '#121110',
    mutedColor: '#57534E',
    borderStyle: 'solid',
    showHolo: false,
    fullBleedArtwork: false,
    duotoneArtwork: false,
    swissGrid: true,
  },
  'poster-cut': {
    id: 'poster-cut',
    name: 'Poster Cut',
    tagline: 'Artwork tràn toàn thân vé, chữ đè tương phản như áp phích sưu tầm',
    paperBg: '#191716',
    stubBg: '#F5F1EA',
    inkColor: '#FAF7F0',
    mutedColor: '#D6D0C6',
    borderStyle: 'solid',
    showHolo: true,
    fullBleedArtwork: true,
    duotoneArtwork: false,
    swissGrid: false,
  },
};

export const TICKET_TEMPLATE_LIST = Object.values(TICKET_TEMPLATES);

export interface ConcertTicketConcert {
  id?: string;
  slug?: string;
  title: string;
  artist?: string;
  category?: string;
  startsAt: string;
  venueName: string;
  city?: string;
  address?: string;
  coverUrl?: string | null;
  accentColor?: string | null;
}

export interface ConcertTicketSeat {
  section?: string;
  row?: string;
  seatCode?: string;
  gate?: string;
  tier?: string;
  priceVnd?: number;
}

export function defaultTemplateForCategory(category?: string): TicketTemplateId {
  switch (category) {
    case 'CONFERENCE':
      return 'swiss-minimal';
    case 'SPORTS':
      return 'festival-holo';
    case 'WORKSHOP':
      return 'classic-offset';
    case 'MUSIC':
    default:
      return 'classic-offset';
  }
}

export function generateTicketSerial(
  concertId?: string,
  ticketId?: string,
  startsAt?: string,
  seatCode?: string,
): string {
  const date = startsAt ? new Date(startsAt) : new Date();
  const valid = !Number.isNaN(date.getTime());
  const yyyy = valid ? date.getFullYear() : 2026;
  const mm = valid ? String(date.getMonth() + 1).padStart(2, '0') : '12';
  const dd = valid ? String(date.getDate()).padStart(2, '0') : '12';
  const seat = (seatCode || 'A17').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 5);
  const hash = String(hashString(`${concertId ?? 'ds'}-${ticketId ?? '01'}`) % 900 + 100);
  return `DS-${yyyy}-${mm}${dd}-${seat || hash}`;
}

export function resolveTicketVisuals(concert: ConcertTicketConcert, variant?: TicketTemplateId) {
  const fallbackPoster = getConcertPortrait(concert.slug || concert.title);
  const artworkSrc = concert.coverUrl || fallbackPoster.src;
  const rawAccent = concert.accentColor || fallbackPoster.accentColor || DEFAULT_ACCENT;
  const accent = ensurePaperContrast(rawAccent, 4.0);
  const accentInk = readableInkOn(accent);
  const templateId = variant ?? defaultTemplateForCategory(concert.category);
  const preset = TICKET_TEMPLATES[templateId];
  return { artworkSrc, fallbackPoster, accent, accentInk, templateId, preset };
}

export function downloadTicketIcs(concert: ConcertTicketConcert, seat?: ConcertTicketSeat) {
  const start = new Date(concert.startsAt);
  const valid = !Number.isNaN(start.getTime());
  const dtStart = valid ? start : new Date(Date.now() + 86400000 * 14);
  const dtEnd = new Date(dtStart.getTime() + 3 * 3600000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const location = [concert.venueName, concert.address, concert.city].filter(Boolean).join(', ');
  const seatText = [seat?.section, seat?.seatCode].filter(Boolean).join(' · ');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TikFlow Daylight Stage//VI',
    'BEGIN:VEVENT',
    `UID:${concert.id ?? 'tikflow'}-${dtStart.getTime()}@tikflow.local`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(dtStart)}`,
    `DTEND:${fmt(dtEnd)}`,
    `SUMMARY:${concert.title.replace(/[\r\n]/g, ' ')}`,
    `LOCATION:${location.replace(/[\r\n]/g, ' ')}`,
    `DESCRIPTION:Vé TikFlow Daylight Stage${seatText ? ` — ${seatText}` : ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${(concert.slug || 'tikflow-ticket').replace(/[^a-z0-9-_]/gi, '-')}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
