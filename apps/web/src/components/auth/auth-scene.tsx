import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, AudioLines } from 'lucide-react';
import { Brand } from '@/components/layout/brand';
import { AuthForm } from './auth-form';
import styles from './pass.module.css';

export function AuthScene({ mode }: { mode: 'login' | 'register' }) {
  const login = mode === 'login';
  return (
    <div className={styles.room} data-mode={mode}>
      <div className={styles.pass} key={mode}>
        <aside className={styles.art} aria-hidden="true">
          <Image
            priority
            unoptimized
            fill
            sizes="(max-width: 800px) 100vw, 48vw"
            src={login ? '/stage/confetti.webp' : '/stage/guitar.webp'}
            alt=""
          />
          <div className={styles.venue}>
            <span>
              <AudioLines size={22} /> TICKFLOW LIVE
            </span>
            <span>VOL. 0{login ? 1 : 2}</span>
          </div>
          <div className={styles.poster}>
            <span>ALL ACCESS PASS</span>
            <p>
              {login ? 'Back' : 'First '}
              <br />
              <i>{login ? 'stage.' : 'show.'}</i>
            </p>
          </div>
          <div className={styles.stub}>
            <div>
              <small>CỬA</small>
              <b>{login ? 'A' : 'B'}</b>
            </div>
            <div>
              <small>HÀNG</small>
              <b>01</b>
            </div>
            <div>
              <small>GHẾ</small>
              <b>{login ? '08' : '09'}</b>
            </div>
            <div className={styles.barcode} />
          </div>
        </aside>
        <div className={styles.body}>
          <div className={styles.top}>
            <Brand />
            <Link href="/">
              <ArrowLeft size={15} /> Trang chủ
            </Link>
          </div>
          <div className={styles.content}>
            <h1>
              {login ? 'Đăng nhập' : 'Tạo tài khoản'}
              <i>.</i>
            </h1>
            <p>
              {login
                ? 'Xem vé của bạn và tiếp tục đặt chỗ.'
                : 'Đăng ký để đặt ghế và lưu vé concert của bạn.'}
            </p>
            <Suspense fallback={<p role="status">Đang tải biểu mẫu…</p>}>
              <AuthForm mode={mode} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
