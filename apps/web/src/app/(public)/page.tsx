import { BoxOffice, SeatViews } from '@/components/sections/BoxOffice';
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
  title: 'Khám phá concert và đặt vé',
  description:
    'Khám phá concert, xem góc nhìn từ ghế và đặt vé điện tử cho đêm diễn bạn yêu thích.',
};

export default function HomePage() {
  return (
    <div className="relative">
      <Hero />
      <Marquee />
      <BoxOffice />
      <FeaturedConcerts />
      <PerforationDivider code="CUT.02" label="ĐỘI HÌNH NGHỆ SĨ" />
      <Lineup />
      <SeatViews />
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
