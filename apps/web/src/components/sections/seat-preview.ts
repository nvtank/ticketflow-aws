import { create } from 'zustand';

export const zones = [
  {
    img: 'front',
    name: 'Sát sân khấu',
    text: 'Nhìn rõ từng biểu cảm của nghệ sĩ, hòa giọng cùng những hàng ghế đầu.',
    section: 'VIP FLOOR',
    row: 'A',
    seatCode: 'A17',
    gate: 'CỔNG 02',
    priceVnd: 1650000,
  },
  {
    img: 'floor',
    name: 'Giữa khán phòng',
    text: 'Nhìn thẳng sân khấu và theo dõi trọn đội hình vũ công.',
    section: 'FLOOR',
    row: 'H',
    seatCode: 'H12',
    gate: 'CỔNG 03',
    priceVnd: 990000,
  },
  {
    img: 'balcony',
    name: 'Khán đài cao',
    text: 'Ngắm toàn cảnh khán phòng khi hàng nghìn chiếc lightstick cùng bật sáng.',
    section: 'BALCONY',
    row: 'K',
    seatCode: 'K08',
    gate: 'CỔNG 05',
    priceVnd: 650000,
  },
] as const;

type Zone = (typeof zones)[number];
export const useSeatPreview = create<{ zone: Zone; select: (zone: Zone) => void }>((set) => ({
  zone: zones[0],
  select: (zone) => set({ zone }),
}));
