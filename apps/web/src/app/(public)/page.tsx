import type { Metadata } from 'next';
import { BoxOffice, SeatViews } from '@/components/sections/BoxOffice';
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
import { FlyingPass } from '@/components/sections/FlyingPass';

export const metadata: Metadata = {
  title: 'Khám phá concert và đặt vé',
  description:
    'Khám phá concert, xem góc nhìn từ ghế và đặt vé điện tử cho đêm diễn bạn yêu thích.',
};

export default function HomePage() {
  return (
    <div className="concert-story">
      <FlyingPass />
      <Hero />
      <Marquee />
      <FeaturedConcerts />
      <BoxOffice />
      <Lineup />
      <Venue />
      <SeatViews />
      <TicketShowcase />
      <Schedule />
      <Gallery />
      <Faq />
      <Cta showPass />
      <Footer />
    </div>
  );
}
