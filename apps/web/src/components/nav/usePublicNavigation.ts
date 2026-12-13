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

  const links: NavigationLink[] = [
    {
      href: '/events',
      label: 'Concert',
      homeHash: '#featured-concerts',
      subtitle: 'Lịch diễn và săn vé trực tuyến',
    },
    {
      href: '/artists',
      label: 'Nghệ sĩ',
      homeHash: '#lineup',
      subtitle: 'Âm sắc và câu chuyện sân khấu',
    },
    ...(workspaceAction ? [workspaceAction] : []),
    {
      href: '/guide',
      label: 'Hướng dẫn',
      homeHash: '#schedule',
      subtitle: 'Quy trình đặt ghế và hoàn chuyển vé',
    },
  ];
  const menu: NavigationLink[] = [
    ...links,
    ...(tickets ? [tickets] : []),
    { href: '/community', label: 'Cộng đồng', subtitle: 'Khoảnh khắc và cảm nhận khán giả' },
    { href: '/about', label: 'Về TickFlow', subtitle: 'Câu chuyện của TickFlow' },
  ];

  return { user, account, tickets, create, workspaceAction, links, menu };
}
