'use client';

import Link from 'next/link';
import { useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  CreditCard,
  Music2,
  ScanLine,
  Search,
  Ticket,
} from 'lucide-react';
import styles from './guide.module.css';

const steps = [
  {
    label: 'Tìm sự kiện',
    title: 'Chọn show muốn xem.',
    icon: Search,
    tasks: [
      'Mở trang Sự kiện và lọc theo ngày hoặc thành phố.',
      'Mở concert để xem giờ diễn, địa điểm và hạng vé.',
      'Bấm “Mở sơ đồ ghế trực tiếp” trên trang concert.',
    ],
    href: '/events',
    action: 'Khám phá sự kiện',
  },
  {
    label: 'Giữ ghế',
    title: 'Chọn ghế và xác nhận giữ chỗ.',
    icon: Ticket,
    tasks: [
      'Trên sơ đồ ghế, chọn những ghế còn trống.',
      'Kiểm tra lại số ghế và tổng tiền.',
      'Bấm “Xác nhận giữ ghế”. Theo dõi đồng hồ ngay khi hệ thống giữ chỗ thành công.',
    ],
    href: '/events',
    action: 'Tìm concert để chọn ghế',
  },
  {
    label: 'Thanh toán',
    title: 'Thanh toán trong thời gian giữ chỗ.',
    icon: CreditCard,
    tasks: [
      'Kiểm tra ghế, số tiền và đồng hồ trên trang thanh toán.',
      'Thực hiện thanh toán theo hướng dẫn trên đơn.',
      'Nếu chưa thấy vé, mở Tài khoản để kiểm tra trạng thái đơn.',
    ],
    href: '/profile',
    action: 'Kiểm tra đơn hàng',
  },
  {
    label: 'Check-in',
    title: 'Mở vé QR khi đến cổng.',
    icon: ScanLine,
    tasks: [
      'Mở “Vé của tôi” sau khi thanh toán được xác nhận.',
      'Chọn vé của concert và kiểm tra vị trí ghế.',
      'Mở mã QR trên vé để nhân viên quét tại cổng.',
    ],
    href: '/my-tickets',
    action: 'Mở Vé của tôi',
  },
] as const;

function Preview({ index }: { index: number }) {
  if (index === 0)
    return (
      <div className={styles.mock}>
        <div className={styles.search}>
          <Search size={18} /> Tìm concert
        </div>
        <div className={styles.result}>
          <Music2 size={32} />
          <span>
            <strong>Đêm nhạc cuối tuần</strong>
            <small>Hà Nội · 19:30</small>
          </span>
          <ArrowUpRight size={18} />
        </div>
        <div className={styles.mockAction}>
          Mở sơ đồ ghế trực tiếp <ArrowRight size={16} />
        </div>
      </div>
    );
  if (index === 1)
    return (
      <div className={styles.mock}>
        <div className={styles.stage}>SÂN KHẤU</div>
        <div className={styles.seats}>
          {['A', 'B', 'C'].flatMap((row) =>
            [1, 2, 3, 4, 5].map((n) => (
              <span key={row + n} data-picked={row === 'B' && n === 3}>
                {row}
                {n}
              </span>
            )),
          )}
        </div>
        <div className={styles.mockAction}>
          Xác nhận giữ ghế B3 <Check size={17} />
        </div>
      </div>
    );
  if (index === 2)
    return (
      <div className={styles.mock}>
        <div className={styles.search}>
          <Clock3 size={18} /> Thời gian giữ ghế <strong>04:32</strong>
        </div>
        <div className={styles.result}>
          <CreditCard size={32} />
          <span>
            <strong>Chi tiết đơn hàng</strong>
            <small>1 vé · Ghế B3</small>
          </span>
        </div>
        <div className={styles.mockAction}>
          Tiếp tục thanh toán <ArrowRight size={16} />
        </div>
      </div>
    );
  return (
    <div className={styles.mock}>
      <div className={styles.pass}>
        <ScanLine size={52} />
        <strong>Vé của tôi</strong>
        <small>Đêm nhạc cuối tuần · B3</small>
      </div>
      <div className={styles.mockAction}>
        Mở mã QR tại cổng <ScanLine size={16} />
      </div>
    </div>
  );
}

export function BookingWalkthrough() {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const step = steps[active]!;

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    const targets: Record<string, number> = {
      ArrowLeft: (active + steps.length - 1) % steps.length,
      ArrowRight: (active + 1) % steps.length,
      Home: 0,
      End: steps.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setActive(target);
    buttons.current[target]?.focus();
  }

  return (
    <section id="booking-guide" className={styles.walkthrough} aria-label="Các bước đặt vé">
      <div role="tablist" aria-label="Chọn bước cần xem" className={styles.tabs}>
        {steps.map(({ label, icon: Icon }, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            id={'guide-tab-' + index}
            aria-selected={index === active}
            aria-controls={'guide-step-' + index}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            tabIndex={index === active ? 0 : -1}
            onKeyDown={moveTab}
            onClick={() => setActive(index)}
          >
            <Icon size={19} aria-hidden="true" /> <span>{label}</span>
          </button>
        ))}
      </div>
      {steps.map(({ title, tasks, href, action }, index) => (
        <div
          key={title}
          id={'guide-step-' + index}
          hidden={index !== active}
          role="tabpanel"
          aria-labelledby={'guide-tab-' + index}
          className={styles.panel}
        >
          {index === active && (
            <div className={styles.panelContent}>
              <div className={styles.instructions}>
                <p className={styles.stepCount}>
                  Bước {active + 1} / {steps.length}
                </p>
                <h2>{step.title}</h2>
                <ol>
                  {tasks.map((task) => (
                    <li key={task}>{task}</li>
                  ))}
                </ol>
                <Link className={styles.action} href={href}>
                  {action}
                  <ArrowUpRight size={18} />
                </Link>
              </div>
              <aside className={styles.visual} aria-label="Minh họa thao tác">
                <p>Minh họa thao tác</p>
                <div aria-hidden="true">
                  <Preview index={active} />
                </div>
              </aside>
            </div>
          )}
        </div>
      ))}
      <div className={styles.pager}>
        <button type="button" disabled={active === 0} onClick={() => setActive(active - 1)}>
          <ArrowLeft size={16} /> Bước trước
        </button>
        <div className={styles.progress} aria-hidden="true">
          {steps.map(({ label }, index) => (
            <span key={label} data-filled={index <= active} />
          ))}
        </div>
        {active < steps.length - 1 ? (
          <button type="button" onClick={() => setActive(active + 1)}>
            Bước tiếp <ArrowRight size={16} />
          </button>
        ) : (
          <Link href="#faq">
            Cần trợ giúp <ArrowDownRightIcon />
          </Link>
        )}
      </div>
    </section>
  );
}

function ArrowDownRightIcon() {
  return <ArrowUpRight size={16} className={styles.downArrow} />;
}
