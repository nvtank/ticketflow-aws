import type { Metadata } from 'next';
import { Hero } from '@/components/sections/Hero';
import { Marquee } from '@/components/sections/Marquee';
import { FeaturedConcerts } from '@/components/sections/FeaturedConcerts';
import { Lineup } from '@/components/sections/Lineup';
import { Venue } from '@/components/sections/Venue';
import { TicketShowcase } from '@/components/sections/TicketShowcase';
import { Schedule } from '@/components/sections/Schedule';
import { Gallery } from '@/components/sections/Gallery';
import { Faq } from '@/components/sections/Faq';
import { Cta } from '@/components/sections/Cta';
import { Footer } from '@/components/sections/Footer';
import { PerforationDivider } from '@/components/ui/PerforationDivider';

export const metadata: Metadata = {
  title: 'TikFlow — Daylight Stage · Sân Khấu Concert Giữa Ban Ngày',
  description:
    'Trải nghiệm khám phá và đặt vé concert trên sân khấu ban ngày: chọn ghế thời gian thực, dải ánh sáng WebGL tương tác và tấm vé offset độc bản cho mỗi đêm diễn.',
};

export default function HomePage() {
  return (
    <div className="relative">
      <Hero />
      <Marquee />
      <FeaturedConcerts />
      <PerforationDivider code="CUT.02" label="ĐỘI HÌNH NGHỆ SĨ" />
      <Lineup />
      <Venue />
      <PerforationDivider code="CUT.05" label="TẤM VÉ OFFSET 3D" />
      <TicketShowcase />
      <PerforationDivider code="CUT.06" label="BẢNG GIỜ SÂN KHẤU" />
      <Schedule />
      <PerforationDivider code="CUT.07" label="KHOẢNH KHẮC LIVE" />
      <Gallery />
      <PerforationDivider code="CUT.08" label="GIẢI ĐÁP" />
      <Faq />
      <Cta />
      <Footer />
    </div>
  );
}
