import { create } from 'zustand';
import { STAGE_IMAGES } from '@/lib/images';
import type { TicketTemplateId } from '@/components/ticket/ticketTemplates';

export const passArtwork = [
  { src: '/stage/headliner.webp', alt: 'Ca sĩ trên sân khấu' },
  { src: '/stage/laser.webp', alt: 'Đèn laser' },
  { src: '/stage/confetti.webp', alt: 'Mưa pháo giấy' },
  ...STAGE_IMAGES.ticketShowcase,
];
export const initialPrint = {
  color: '#FF4A1C',
  title: '',
  artwork: 0,
  template: 'classic-offset' as TicketTemplateId,
};
export const usePass = create<typeof initialPrint & { flips: number; flip: () => void }>((set) => ({
  ...initialPrint,
  flips: 0,
  flip: () => set((s) => ({ flips: s.flips + 1 })),
}));
