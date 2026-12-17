'use client';

import { roleHome } from '@/lib/auth-session';
import { useAuthState } from '@/stores/auth';

export interface NavigationLink {
  href: string;
  label: string;
  homeHash?: string;
  subtitle: string;
}

const createEvent = {
  href: '/organizer/events/new',
  label: 'Tạo vé',
  subtitle: 'Tạo concert, thiết kế sơ đồ ghế và in vé',
};
const reviewEvents = {
  href: '/admin/events',
  label: 'Duyệt sự kiện',
  subtitle: 'Kiểm tra và phê duyệt sự kiện',
};
const myTickets = {
  href: '/my-tickets',
  label: 'Vé của tôi',
  subtitle: 'Bộ sưu tập vé 3D và mã QR check-in',
};

const accountLabels = {
  ADMIN: 'Quản trị',
  ORGANIZER: 'Nhà tổ chức',
  STAFF: 'Soát vé',
  CUSTOMER: 'Tài khoản',
};

// Each workspace has its own AuthGate. Admins review events, organizers create them.
export function usePublicNavigation() {
  const user = useAuthState((s) => (s.status === 'authenticated' ? s.user : null));
  const role = user?.role;
  const account = user
    ? { href: roleHome(user.role), label: accountLabels[user.role] }
    : { href: '/login', label: 'Đăng nhập' };
  const tickets = role === 'CUSTOMER' ? myTickets : null;
  const create = role === 'ORGANIZER' ? createEvent : null;
  const workspaceAction = role === 'ADMIN' ? reviewEvents : create;

  const explore: NavigationLink[] = [
    {
      href: '/events',
      label: 'Sự kiện',
      subtitle: 'Tất cả sự kiện, từ âm nhạc đến thể thao',
    },
    {
      href: '/events?category=MUSIC',
      label: 'Concert',
      homeHash: '#featured-concerts',
      subtitle: 'Lịch diễn và vé các đêm nhạc',
    },
    {
      href: '/artists',
      label: 'Nghệ sĩ',
      subtitle: 'Âm sắc và câu chuyện sân khấu',
    },
    { href: '/community', label: 'Cộng đồng', subtitle: 'Khoảnh khắc và cảm nhận khán giả' },
  ];
  const guide = {
    href: '/guide',
    label: 'Hướng dẫn',
    subtitle: 'Quy trình đặt ghế, hoàn và chuyển vé',
  };
  const links: NavigationLink[] = [...explore, workspaceAction ?? guide];
  const menu: NavigationLink[] = [
    ...explore,
    ...(workspaceAction ? [workspaceAction] : []),
    ...(tickets ? [tickets] : []),
    guide,
    { href: '/about', label: 'Về TickFlow', subtitle: 'Câu chuyện của TickFlow' },
    { href: '/contributors', label: 'Đội ngũ', subtitle: 'Những người tạo nên TickFlow' },
  ];

  return { user, account, tickets, create, workspaceAction, links, menu };
}
