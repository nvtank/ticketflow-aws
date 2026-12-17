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

export function guideAnswer(topic: Topic, q: string) {
  if (topic === 'queue') {
    if (/f5|refresh|tai lai|lam moi|mat luot/.test(q))
      return 'Bạn vẫn giữ vị trí khi tải lại trang trong thời hạn phiên chờ.';
    if (/het han|het gio|roi hang|thoat/.test(q))
      return 'Nếu rời hàng hoặc hết hạn phiên, bạn cần vào lại và nhận vị trí mới.';
    if (/bao lau|thoi gian|dong ho/.test(q))
      return 'Đồng hồ hiển thị thời gian còn lại của phiên, không dự báo lúc đến lượt. Trang tự cập nhật vị trí và mở sơ đồ khi tới lượt.';
    return 'Phòng chờ giới hạn số người chọn ghế cùng lúc. Bấm “Vào hàng đợi” để nhận vị trí. Khi đến lượt, sơ đồ tự mở. Vị trí trong hàng chưa giữ ghế cho bạn.';
  }
  if (topic === 'entry')
    return 'Sau khi thanh toán thành công, vào “Vé của tôi” và mở đúng vé để xem mã QR tại cổng.';
  if (topic === 'payment')
    return 'Xác nhận giữ ghế để tạo đơn, kiểm tra số tiền và thanh toán trước hạn. Vé sẽ xuất hiện trong “Vé của tôi” sau khi giao dịch thành công.';
  if (topic === 'seats')
    return 'Bấm “Chọn ghế” trên trang sự kiện. Nếu có hàng đợi, hãy vào hàng và đợi đến lượt. Chọn các ghế trống rồi bấm “Xác nhận giữ ghế”.';
  return 'Tìm sự kiện, bấm “Chọn ghế” và đăng nhập tài khoản khán giả. Vào hàng đợi nếu có, chọn ghế trên sơ đồ, xác nhận giữ ghế và thanh toán trước hạn. Mở “Vé của tôi” để xem QR.';
}
