'use client';

import { useState } from 'react';
import { Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';

const questions = [
  {
    code: 'Q.01',
    title: 'Chọn ghế có nghĩa là tôi đã giữ được ghế chưa?',
    answer:
      'Chưa. Bạn cần bấm xác nhận giữ ghế và nhận thông báo thành công. Lúc này thời gian giữ chỗ mới bắt đầu. Nếu người khác vừa giữ ghế đó, bạn sẽ được thông báo để chọn vị trí khác.',
  },
  {
    code: 'Q.02',
    title: 'Tôi có bao lâu để thanh toán?',
    answer:
      'Thời gian giữ chỗ mặc định là 5 phút. Hãy theo dõi đồng hồ trên trang chọn ghế và thanh toán. Khi hết hạn, chỗ ngồi có thể được mở lại cho người khác; bạn cần bắt đầu lượt giữ chỗ mới.',
  },
  {
    code: 'Q.03',
    title: 'Tôi xem vé và mã QR ở đâu?',
    answer:
      'Sau khi hệ thống xác nhận thanh toán thành công, vào “Vé của tôi”, chọn vé để mở mã QR và thông tin ghế. Không chia sẻ hình ảnh mã QR công khai vì vé chỉ được check-in một lần.',
  },
  {
    code: 'Q.04',
    title: 'Thanh toán xong nhưng chưa thấy vé thì sao?',
    answer:
      'Mở lại trang đơn hàng để kiểm tra trạng thái. Việc quay về trang kết quả chưa có nghĩa thanh toán đã được xác nhận. Trường hợp thanh toán đến sau khi hết hạn giữ ghế sẽ cần xử lý riêng và không tự động phát hành vé.',
  },
  {
    code: 'Q.05',
    title: 'Tại sao tôi phải vào phòng chờ?',
    answer:
      'Một số sự kiện sử dụng phòng chờ để giới hạn số người đặt vé cùng lúc. Giữ trang mở và chờ đến lượt. Vào được khu đặt vé không bảo đảm còn ghế; hãy kiểm tra sơ đồ khi được cấp quyền vào.',
  },
  {
    code: 'Q.06',
    title: 'Ai có thể viết đánh giá trên TikFlow?',
    answer:
      'Người đã đăng nhập và có vé đã thanh toán, còn hợp lệ của sự kiện có thể đánh giá trải nghiệm đặt vé. Mỗi người có một đánh giá cho mỗi sự kiện, có thể cập nhật hoặc xóa. Nội dung tập trung vào quá trình đặt và nhận vé, không phải xác nhận đã tham dự một sự kiện chưa diễn ra.',
  },
  {
    code: 'Q.07',
    title: 'Các sự kiện và nghệ sĩ demo có diễn ra thật không?',
    answer:
      'TikFlow hiện là dự án chạy local. Sự kiện trong dữ liệu mẫu và nghệ sĩ có nhãn Demo phục vụ kiểm thử và khám phá sản phẩm, không phải lịch biểu diễn hay thông báo bán vé thực tế.',
  },
];

export function GuideFaq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {questions.map((question, index) => {
        const isOpen = open === index;
        return (
          <div
            key={question.title}
            className={cn(
              'overflow-hidden rounded-[14px] border transition-colors',
              isOpen ? 'border-ink bg-paper' : 'border-ink/15 bg-paper-2 hover:border-ink/40',
            )}
          >
            <h3>
              <button
                type="button"
                id={`faq-question-${index}`}
                aria-expanded={isOpen}
                aria-controls={`faq-answer-${index}`}
                onClick={() => setOpen(isOpen ? null : index)}
                className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left sm:px-6"
              >
                <span className="flex items-baseline gap-4">
                  <span className="ds-mono shrink-0 text-accent">{question.code}</span>
                  <span className="font-display text-lg font-semibold text-ink">
                    {question.title}
                  </span>
                </span>
                <span
                  className={cn(
                    'inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-ink/20 transition-transform duration-300',
                    isOpen ? 'rotate-45 border-ink bg-highlight text-ink' : 'bg-paper text-ink',
                  )}
                >
                  <Scissors className="size-3.5" />
                </span>
              </button>
            </h3>
            <div
              id={`faq-answer-${index}`}
              role="region"
              aria-labelledby={`faq-question-${index}`}
              className={cn(
                'grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.7,0,0.2,1)]',
                isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
              )}
            >
              <div className="overflow-hidden">
                <div className="ds-perf-rule-h mx-5 opacity-70" aria-hidden="true" />
                <p className="px-5 pt-3 pb-6 text-sm leading-7 text-ink-soft sm:px-6 sm:pl-[4.5rem]">
                  {question.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
