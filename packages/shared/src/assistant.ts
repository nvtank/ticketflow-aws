// The model can request a key. Only the server can resolve it into a page or a scoped record.
const common = {
  home: ['Trang chủ', '/'],
  events: ['Khám phá sự kiện', '/events'],
  artists: ['Danh sách nghệ sĩ', '/artists'],
  community: ['Cộng đồng và đánh giá', '/community'],
  guide: ['Hướng dẫn đặt vé', '/guide'],
  about: ['Giới thiệu TickFlow', '/about'],
  contributors: ['Đội ngũ phát triển', '/contributors'],
  system: ['Trạng thái hệ thống', '/system'],
};
const signedIn = {
  profile: ['Hồ sơ và bảo mật', '/profile'],
  notifications: ['Thông báo của tôi', '/notifications'],
};
const operations = (role: 'admin' | 'organizer') => ({
  dashboard: ['Bảng điều khiển', '/' + role],
  manage: ['Quản lý sự kiện', '/' + role + '/events'],
  operations: ['Vận hành sự kiện', '/' + role + '/operations'],
  scan: ['Quét vé tại cổng', '/' + role + '/operations'],
  refunds: ['Xử lý hoàn tiền', '/' + role + '/refunds'],
});

export function assistantPages(role: string): Record<string, string[]> {
  switch (role) {
    case 'CUSTOMER':
      return {
        ...common,
        ...signedIn,
        tickets: ['Vé của tôi và mã QR', '/my-tickets'],
        transfer: ['Chuyển hoặc cấp lại vé', '/my-tickets'],
        transfers: ['Lời mời chuyển vé', '/my-tickets/transfers'],
        orders: ['Lịch sử đơn hàng', '/profile#orders'],
        checkout: ['Tiếp tục thanh toán', '/profile#orders'],
        refunds: ['Theo dõi hoàn tiền', '/refunds'],
      };
    case 'ORGANIZER':
      return {
        ...common,
        ...signedIn,
        ...operations('organizer'),
        create: ['Tạo sự kiện mới', '/organizer/events/new'],
        analytics: ['Phân tích bán vé', '/organizer/analytics'],
      };
    case 'STAFF':
      return {
        ...common,
        ...signedIn,
        dashboard: ['Lịch phân công', '/staff'],
        scan: ['Quét vé tại cổng', '/staff'],
      };
    case 'ADMIN':
      return {
        ...common,
        ...signedIn,
        ...operations('admin'),
        organizations: ['Duyệt tổ chức', '/admin/organizations'],
        users: ['Quản lý người dùng', '/admin/users'],
        monitoring: ['Giám sát hệ thống', '/admin/monitoring'],
        mail: ['Lịch sử gửi email', '/admin/email-deliveries'],
      };
    default:
      return { ...common, login: ['Đăng nhập', '/login'], register: ['Đăng ký', '/register'] };
  }
}
// Shared by the search tool, API citation parser and chat history renderer.
export const musicDomains = [
  'billboard.com',
  'grammy.com',
  'allmusic.com',
  'music.apple.com',
  'musicbrainz.org',
  'rollingstone.com',
  'nme.com',
  'pitchfork.com',
  'setlist.fm',
  'songkick.com',
  'bandsintown.com',
  'ticketmaster.com',
  'livenation.com',
  'livenation.asia',
  'ticketbox.vn',
  'vietcetera.com',
  'billboardvn.vn',
  'weverse.io',
  'concertarchives.org',
];

export function musicSource(href: string) {
  if (/^https:\/\/www\.wikidata\.org\/wiki\/Q\d+$/.test(href)) return 'wikidata.org';
  if (!/^https:\/\//.test(href) || href.length > 500 || /[\s\\]/.test(href)) return;
  try {
    const url = new URL(href);
    if (url.username || url.password || url.port) return;
    return musicDomains.find((d) => url.hostname === d || url.hostname.endsWith('.' + d));
  } catch {
    return;
  }
}
