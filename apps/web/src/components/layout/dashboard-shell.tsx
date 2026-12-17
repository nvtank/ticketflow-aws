'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ArrowUpRight,
  Bell,
  LayoutDashboard,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import type { UserRole } from '@tixflow/shared';
import { Brand } from './brand';
import { LogoutButton } from '@/components/auth/logout-button';
import { Navbar } from '@/components/nav/Navbar';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useNavigation } from '@/stores/navigation';
import { cn } from '@/lib/utils';

const roleDetails = {
  ORGANIZER: { title: 'Nhà tổ chức', base: '/organizer', icon: Ticket },
  STAFF: { title: 'Nhân viên soát vé', base: '/staff', icon: Users },
  ADMIN: { title: 'Quản trị hệ thống', base: '/admin', icon: ShieldCheck },
} as const;

export type DashboardRole = Exclude<UserRole, 'CUSTOMER'>;

export function DashboardShell({
  role,
  children,
}: {
  role: DashboardRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { sidebarOpen, setSidebarOpen } = useNavigation();
  const details = roleDetails[role];
  const active = (href: string) =>
    href === details.base
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b px-6 py-7">
        <Brand />
        <p className="mt-3 text-xs text-muted-foreground">
          Không gian {details.title.toLowerCase()}
        </p>
      </div>
      <nav aria-label="Điều hướng dashboard" className="flex-1 space-y-2 overflow-y-auto p-4">
        {[
          { href: details.base, label: 'Tổng quan', icon: LayoutDashboard },
          ...(role === 'ORGANIZER'
            ? [
                { href: '/organizer/events', label: 'Quản lý sự kiện', icon: Ticket },
                { href: '/organizer/analytics', label: 'Phân tích bán vé', icon: Activity },
                { href: '/organizer/operations', label: 'Vận hành & check-in', icon: ShieldCheck },
                { href: '/organizer/refunds', label: 'Yêu cầu hoàn tiền', icon: Ticket },
              ]
            : role === 'ADMIN'
              ? [
                  { href: '/admin/events', label: 'Phê duyệt sự kiện', icon: Ticket },
                  { href: '/admin/users', label: 'Người dùng', icon: Users },
                  { href: '/admin/organizations', label: 'Tổ chức', icon: ShieldCheck },
                  { href: '/admin/monitoring', label: 'Giám sát', icon: Activity },
                  { href: '/admin/operations', label: 'Vận hành & check-in', icon: ShieldCheck },
                  { href: '/admin/refunds', label: 'Xử lý hoàn tiền', icon: Ticket },
                  { href: '/admin/email-deliveries', label: 'Theo dõi email', icon: Activity },
                ]
              : []),
          { href: '/profile', label: 'Hồ sơ của tôi', icon: Users },
          { href: '/notifications', label: 'Thông báo', icon: Bell },
          { href: '/system', label: 'Trạng thái hệ thống', icon: Activity },
          { href: '/events', label: 'Khám phá sự kiện', icon: ArrowUpRight },
          { href: '/guide', label: 'Hướng dẫn sử dụng', icon: Ticket },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            onClick={() => setSidebarOpen(false)}
            key={href}
            href={href}
            aria-current={active(href) ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium',
              active(href)
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted',
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="m-4 rounded-2xl border bg-muted/40 p-4">
        <div className="mb-3">
          <LogoutButton />
        </div>
        <p className="text-xs font-semibold">TickFlow Workspace</p>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          Tài khoản đã được xác thực. Quyền thao tác được kiểm tra tại máy chủ.
        </p>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="workspace-sidebar sticky top-0 hidden h-dvh border-r lg:block">
        {sidebar}
      </aside>
      <div className="min-w-0 pt-3 sm:pt-4">
        <Navbar workspace={{ title: details.title, onOpen: () => setSidebarOpen(true) }} />
        <main
          id="main-content"
          className="workspace-main mx-auto max-w-7xl px-5 py-8 md:px-9 md:py-10"
        >
          {children}
        </main>
      </div>
      <Dialog open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <DialogContent className="workspace-sidebar workspace-sidebar-panel top-0 left-0 h-dvh w-[min(90vw,340px)] max-w-none translate-x-0 translate-y-0 rounded-none p-0">
          <DialogTitle className="sr-only">Điều hướng {details.title}</DialogTitle>
          <DialogDescription className="sr-only">Menu của không gian làm việc.</DialogDescription>
          {sidebar}
        </DialogContent>
      </Dialog>
    </div>
  );
}
