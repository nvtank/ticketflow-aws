import type { Metadata } from 'next';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import 'lenis/dist/lenis.css';
import { Providers } from '@/components/providers';
import { TickFlowAI } from '@/components/assistant/tickflow-ai';
import { STAGE_IMAGES } from '@/lib/images';
import './globals.css';
import './site-ui.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://127.0.0.1:3000'),
  title: { default: 'TickFlow — Daylight Stage · Tạo & Đặt Vé Concert', template: '%s | TickFlow' },
  description:
    'Nền tảng tạo và đặt vé concert TickFlow theo phong cách Daylight Stage — sân khấu giữa ban ngày, chọn ghế trực quan và sở hữu tấm vé in ấn độc bản cho từng đêm diễn.',
  openGraph: {
    title: 'TickFlow — Daylight Stage',
    description:
      'Một sân khấu concert giữa ban ngày: khám phá show diễn, chọn ghế trực tiếp và giữ trọn tấm vé kỷ niệm của riêng bạn.',
    images: [
      {
        url: STAGE_IMAGES.og.src,
        width: STAGE_IMAGES.og.width,
        height: STAGE_IMAGES.og.height,
        alt: STAGE_IMAGES.og.alt,
      },
    ],
    locale: 'vi_VN',
    type: 'website',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <a href="#main-content" className="skip-link">
          Chuyển đến nội dung chính
        </a>
        <div className="ds-paper-grain" aria-hidden="true" />
        <Providers>
          {children}
          <TickFlowAI />
        </Providers>
      </body>
    </html>
  );
}
