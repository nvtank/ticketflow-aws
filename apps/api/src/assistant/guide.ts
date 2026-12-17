import { fold } from './search';

export const guideTopics = ['booking', 'overview', 'queue', 'seats', 'payment', 'entry'] as const;
type Topic = (typeof guideTopics)[number];
const queueWords =
  /\b(hang (cho|doi)|phong cho|xep hang|cho (den )?luot|vao luot|waiting room|queue)\b/;

export function asksAboutQueue(question: string, previous?: string) {
  const q = fold(question).replace(/\s+/g, ' ');
  if (queueWords.test(q)) return true;
  return (
    !!previous &&
    queueWords.test(fold(previous)) &&
    /\b(f5|refresh|tai lai|lam moi|mat (luot|cho|vi tri)|bao lau|doi bao|cho bao|het (gio|han)|thoat ra|roi khoi|den luot|chac chan co ve)\b/.test(
      q,
    )
  );
}

export function guideTopic(question: string, planned?: Topic | null, previous?: string): Topic {
  if (asksAboutQueue(question, previous)) return 'queue';
  if (planned) return planned;
  const q = fold(question);
  if (/\b(thanh toan|tra tien)\b/.test(q)) return 'payment';
  if (/\b(chon ghe|giu ghe|giu cho|so do ghe)\b/.test(q)) return 'seats';
  if (/\b(ma qr|vao cong|ve cua toi|check.in)\b/.test(q)) return 'entry';
  return 'booking';
}

export const guideFacts = {
  booking: [
    'Sự kiện',
    'Chọn ghế',
    'Tài khoản khán giả',
    'Ghế trống',
    'Xác nhận giữ ghế',
    'Thanh toán trước hạn',
    'Vé của tôi',
    'Mã QR tại cổng',
  ],
  queue: {
    enabled: 'tùy sự kiện',
    purpose: 'giới hạn số người chọn ghế cùng lúc, tránh quá tải, cấp lượt theo thứ tự',
    join: 'Vào hàng đợi',
    updates: 'tự động cập nhật và mở sơ đồ khi tới lượt',
    position: 'mỗi tài khoản một vị trí, làm mới trang trong phiên còn hạn vẫn giữ nguyên thứ tự',
    expires: 'đồng hồ là hạn phiên, không phải thời gian dự kiến đến lượt',
    leave: 'rời hàng hoặc hết hạn phải vào lại, nhận vị trí mới',
    reservation: 'chưa giữ ghế, không đảm bảo có vé',
  },
  seats: 'chỉ giữ ghế sau khi máy chủ xác nhận, thời gian giới hạn',
  payment: 'kiểm tra tổng tiền, thanh toán trước khi hết hạn giữ ghế',
  entry: 'mã QR trong Vé của tôi sau khi thanh toán thành công',
  actions: 'Thao tác trong chat theo vai trò, thay đổi dữ liệu cần xác nhận',
};
