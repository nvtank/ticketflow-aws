import { assistantPages } from '@tixflow/shared';
import type { Principal } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { ownedTicket } from '../tickets/ticket-owner';
import { fold, namedEvents } from './search';
import { localDate } from './lookup';

export type PageLink = { label: string; href: string };
export function pageLink(role: string, key: string): PageLink | undefined {
  const pages = assistantPages(role);
  const page = Object.hasOwn(pages, key) ? pages[key] : undefined;
  return page ? { label: page[0]!, href: page[1]! } : undefined;
}

export function requestedPage(q: string, role: string) {
  const label = Object.entries(assistantPages(role)).find(([, page]) => fold(page[0]!) === q);
  if (label) return label[0];
  if (
    /\b(huong dan|tai sao|vi sao|lam sao|the nao|la gi|cach (mua|dat|dung)|bao nhieu|may (ve|don))\b/.test(
      q,
    )
  )
    return;
  if (/\b(khoa|mo khoa|vo hieu hoa|kich hoat) (tai khoan|nguoi dung|user)\b/.test(q))
    return 'users';
  if (/\b(gui lai email|gui email|gui mail|email deliveries|thu dien tu)\b/.test(q)) return 'mail';
  if (/\b(giam sat|monitoring|hieu nang)\b/.test(q)) return 'monitoring';
  if (/\b(trang thai he thong|he thong co on)\b/.test(q)) return 'system';
  if (/\b(thong bao|hop thu|notifications?)\b/.test(q)) return 'notifications';
  if (
    /\b(tai khoan cua toi|thong tin ca nhan|ho so (ca nhan|cua toi)|profile|doi mat khau|lien ket google|dang xuat|doi ten|cap nhat so dien thoai)\b/.test(
      q,
    )
  )
    return 'profile';
  if (/\b(dang ky|tao tai khoan)\b/.test(q)) return 'register';
  if (/\b(dang nhap|login)\b/.test(q)) return 'login';
  if (/\b(chuyen (nhuong )?ve|tang ve|nhan ve|cap lai ve|doi ma qr)\b/.test(q))
    return /loi moi|nhan ve|chap nhan|tu choi|huy chuyen|lich su/.test(q)
      ? 'transfers'
      : 'transfer';
  if (
    /\b(hoan tien|hoan ve|refund)\b/.test(q) &&
    (role !== 'CUSTOMER' || /theo doi|danh sach|trang thai|lich su|da gui|xem/.test(q))
  )
    return 'refunds';
  if (/\b(kiem tra ve|check[ -]?in|soat ve|quet (ma|ve|qr)|mo may quet|danh sach khach)\b/.test(q))
    return role === 'STAFF' && /kiem tra ve|lich phan cong|duoc phan cong/.test(q)
      ? undefined
      : 'scan';
  if (
    /\b(van hanh|cau hinh cong|cong vao|diem danh|bao cao tham du|xuat (file|csv)|hoan su kien|huy su kien|doi lich|cau hinh qr|qr dong)\b/.test(
      q,
    )
  )
    return 'operations';
  if (/\b(thanh toan|tra tien|checkout|payos)\b/.test(q) && !/da thanh toan|da tra tien/.test(q))
    return 'checkout';
  if (/\b(don hang|don mua|cac don|don cua toi)\b/.test(q)) return 'orders';
  if (/\b(qr|ve cua (toi|minh|tao|em)|vi ve|ve (toi |minh )?da (mua|dat)|xem lai ve)\b/.test(q))
    return 'tickets';
  if (
    /\b(quan ly (su kien|concert)|sua su kien|xoa (ban nhap|su kien)|go nhan vien|mo ban|khoa ghe|chinh sua su kien|su kien cua toi|su kien nhap|thiet ke (so do|ghe)|cai dat hang doi|cau hinh hang doi)\b/.test(
      q,
    )
  )
    return 'manage';
  if (/\b(dashboard|bang dieu khien|trang quan tri|khong gian lam viec)\b/.test(q))
    return 'dashboard';
  if (/\b(phan tich|analytics|thong ke ban ve)\b/.test(q)) return 'analytics';
  if (/\b(quan ly to chuc|danh sach to chuc)\b/.test(q)) return 'organizations';
  if (/\b(trang chu|home)\b/.test(q)) return 'home';
  if (/\b(gioi thieu tickflow)\b/.test(q)) return 'about';
  if (/\b(doi ngu|nguoi phat trien|cong tac vien)\b/.test(q)) return 'contributors';
  if (/^((mo|xem) )?(cong dong|xem danh gia|review)$/.test(q)) return 'community';
  if (/\b(danh sach nghe si|cac nghe si|trang nghe si)\b/.test(q)) return 'artists';
  if (/\b(danh sach su kien|mo trang su kien|lich su kien)\b/.test(q)) return 'events';
}

export const denied =
  'Vai trò hiện tại của bạn không có quyền thực hiện thao tác này. Bạn có thể xem các chức năng trong mục Thao tác.';
export async function navigate(
  db: DatabaseService,
  p: Principal | undefined,
  key: string,
  question: string,
  target?: string,
) {
  const role = p?.user.role ?? 'GUEST';
  const page = pageLink(role, key);
  if (!page)
    return p
      ? { answer: denied, links: [] }
      : {
          answer: 'Bạn hãy đăng nhập tài khoản có quyền sử dụng chức năng này.',
          links: [pageLink(role, 'login')!],
        };
  const links = [page];
  const userId = p?.user.id;
  if (userId && role === 'CUSTOMER') {
    if (key === 'tickets' || key === 'transfer') {
      const items = await db.ticket.findMany({
        where: { ...ownedTicket(userId), status: 'VALID' },
        select: {
          id: true,
          seat: { select: { code: true } },
          orderItem: {
            select: {
              order: {
                select: {
                  event: { select: { title: true, slug: true } },
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      const rows = items.map((i) => ({ ...i.orderItem.order.event, id: i.id, code: i.seat.code }));
      const matches = namedEvents(rows, target || question);
      const choices = (matches.length ? matches : rows).slice(0, 4);
      return {
        answer: !rows.length
          ? 'Bạn chưa có vé hợp lệ. Vé và QR sẽ hiện sau khi thanh toán thành công.'
          : key === 'transfer'
            ? 'Chọn vé để xem các tùy chọn chuyển hoặc cấp lại vé.'
            : 'Mở vé theo ghế bên dưới để xem mã QR hiện tại. Mã được kiểm tra lại trên trang vé.',
        links: [
          ...choices.map((t) => ({ label: t.title + ' · ' + t.code, href: '/my-tickets/' + t.id })),
          ...links,
        ],
      };
    }
    if (key === 'checkout' || key === 'orders') {
      const paying = key === 'checkout';
      const orders = await db.order.findMany({
        where: {
          userId,
          ...(paying ? { status: 'PENDING_PAYMENT', expiresAt: { gt: new Date() } } : {}),
        },
        select: { id: true, totalVnd: true, status: true, event: { select: { title: true } } },
        orderBy: { createdAt: 'desc' },
        take: 4,
      });
      const status = {
        PENDING_PAYMENT: 'Chờ thanh toán',
        PAID: 'Đã thanh toán',
        CANCELLED: 'Đã hủy',
        EXPIRED: 'Hết hạn',
        PAYMENT_FAILED: 'Thanh toán lỗi',
        REFUND_REQUIRED: 'Cần hoàn tiền',
      };
      return {
        answer: orders.length
          ? paying
            ? 'Mở đơn còn hạn để kiểm tra tổng tiền và thanh toán.'
            : 'Các đơn gần đây của bạn.'
          : paying
            ? 'Bạn chưa có đơn chờ thanh toán còn hạn. Hãy xác nhận giữ ghế trên sơ đồ để tạo đơn.'
            : 'Bạn chưa có đơn hàng.',
        links: [
          ...orders.map((o) => ({
            label:
              o.event.title +
              ' · ' +
              status[o.status] +
              ' · ' +
              o.totalVnd.toLocaleString('vi-VN') +
              ' đ',
            href: '/checkout/' + o.id,
          })),
          pageLink(role, 'orders')!,
          ...(!orders.length ? [pageLink(role, 'events')!] : []),
        ],
      };
    }
  }
  if (key === 'notifications' && userId) {
    const count = await db.notification.count({ where: { userId, readAt: null } });
    return { answer: 'Bạn có ' + count + ' thông báo chưa đọc.', links };
  }
  if (userId && ['manage', 'operations', 'scan'].includes(key)) {
    const where =
      role === 'ADMIN'
        ? {}
        : role === 'ORGANIZER'
          ? { organization: { members: { some: { userId } } } }
          : { assignments: { some: { userId } } };
    const events = await db.event.findMany({
      where,
      select: { id: true, title: true, slug: true, startsAt: true },
      orderBy: { startsAt: 'asc' },
    });
    const matches = namedEvents(events, target || question);
    const choices = matches.length
      ? matches
      : target
        ? []
        : events.filter((e) => +e.startsAt >= Date.now());
    const suffix = key === 'manage' ? '' : '/' + key;
    return {
      answer: !choices.length
        ? 'Chưa tìm thấy sự kiện phù hợp trong phạm vi của bạn.'
        : 'Chọn sự kiện để mở ' + page.label.toLowerCase() + '.',
      links: [
        ...choices.slice(0, 5).map((e) => ({
          label: e.title + ' · ' + localDate(e.startsAt),
          href: '/' + role.toLowerCase() + '/events/' + e.id + suffix,
        })),
        ...links,
      ],
    };
  }
  return { answer: 'Mở “' + page.label + '” bên dưới để tiếp tục.', links };
}
