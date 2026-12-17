import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Github } from 'lucide-react';
import { GuideFaq } from '@/components/discovery/guide-faq';
import { repositoryUrl } from '@/lib/site';
import { BookingWalkthrough } from './booking-walkthrough';
import styles from './guide.module.css';

export const metadata: Metadata = { title: 'Hướng dẫn đặt vé | TickFlow' };

export default function GuidePage() {
  return (
    <div className={styles.guide}>
      <header className={styles.intro}>
        <div>
          <p className="eyebrow">Hướng dẫn đặt vé</p>
          <h1>
            Từ chọn show
            <br />
            đến <em>quét vé.</em>
          </h1>
        </div>
        <div className={styles.introAside}>
          <p>Chọn bước bạn đang cần. Mỗi bước có hình minh họa và nút dẫn đến đúng trang.</p>
          <Link href="#faq">
            Xử lý sự cố và câu hỏi <ArrowDownRight size={17} />
          </Link>
        </div>
      </header>

      <BookingWalkthrough />

      <section id="faq" className={styles.faq} aria-labelledby="faq-title">
        <div>
          <p className="eyebrow">Trợ giúp</p>
          <h2 id="faq-title">Đang gặp vướng mắc?</h2>
          <a href={repositoryUrl + '/issues'} target="_blank" rel="noopener noreferrer">
            <Github size={17} /> Báo lỗi trên GitHub <ArrowUpRight size={15} />
          </a>
          <p>
            Khi báo lỗi, hãy mô tả bước đang gặp vấn đề. Giữ riêng mã QR vé và thông tin thanh toán.
          </p>
        </div>
        <GuideFaq />
      </section>
    </div>
  );
}
