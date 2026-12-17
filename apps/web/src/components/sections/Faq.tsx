'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useSectionTheme } from '@/hooks/useSectionTheme';
import { StageLink } from '@/components/nav/TicketTransition';

const questions = [
  [
    'Mình chọn chỗ ngồi ở đâu?',
    'Mở concert bạn thích, chọn suất diễn rồi xem sơ đồ ghế. Chọn khu vực để xem giá vé và những ghế còn trống. Góc nhìn trên trang chủ là ảnh minh họa.',
  ],
  [
    'Ghế được giữ trong bao lâu?',
    'Sau khi xác nhận giữ chỗ, hãy theo dõi đồng hồ đếm ngược trên màn hình thanh toán. Khi hết giờ, ghế có thể được mở lại cho người khác.',
  ],
  [
    'Tìm vé ở đâu sau khi thanh toán?',
    'Đăng nhập bằng tài khoản đã đặt vé, vào “Vé của tôi” và chọn đúng đêm diễn. Bạn có thể mở vé ngay trên điện thoại khi đến cổng.',
  ],
  [
    'Vào cổng cần chuẩn bị gì?',
    'Mở sẵn mã QR trên vé của bạn, tăng độ sáng màn hình và đến đúng cổng ghi trên vé. Giữ mã QR riêng tư và kiểm tra yêu cầu của ban tổ chức trước khi đi.',
  ],
  [
    'Có thể chuyển hoặc hoàn vé không?',
    'Chính sách tùy từng concert. Mở chi tiết vé trong tài khoản để xem các lựa chọn chuyển nhượng hoặc yêu cầu hoàn tiền được hỗ trợ.',
  ],
  [
    'Mình muốn tổ chức concert thì sao?',
    'Dùng tài khoản nhà tổ chức để tạo sự kiện, thêm lịch diễn, sơ đồ khu vực và giá vé. Kiểm tra lại thông tin trước khi gửi duyệt.',
  ],
] as const;

export function Faq() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useSectionTheme(ref, { code: 'SEC.08', label: 'GIẢI ĐÁP', navTheme: 'dark' });
  return (
    <section id="faq" ref={ref} className="story-faq">
      <div>
        <p className="story-kicker">08 &nbsp; / &nbsp; Hỏi đáp</p>
        <h2 className="story-title">
          Trước khi <br />
          <em>lên đường.</em>
        </h2>
        <StageLink href="/guide" className="story-link">
          Hướng dẫn đặt vé <ArrowUpRight size={18} />
        </StageLink>
      </div>
      <div>
        {questions.map(([q, a], i) => (
          <div key={q} className="faq-row" data-open={i === active}>
            <h3>
              <button
                type="button"
                aria-expanded={i === active}
                aria-controls={'answer-' + i}
                onClick={() => setActive(active === i ? -1 : i)}
              >
                <span>0{i + 1}</span>
                {q}
                <Plus />
              </button>
            </h3>
            <div className="faq-answer" id={'answer-' + i} aria-hidden={i !== active}>
              <div>
                <p>{a}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
