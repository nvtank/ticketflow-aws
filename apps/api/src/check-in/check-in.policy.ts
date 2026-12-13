import type { AdmissionOutcome } from '@tixflow/shared';
export const admissionMessages: Record<AdmissionOutcome, string> = {
  VALID: 'Vé hợp lệ, sẵn sàng check-in.',
  ALREADY_USED: 'Vé đã được sử dụng.',
  WRONG_EVENT: 'Vé không thuộc sự kiện này.',
  CANCELLED: 'Vé đã bị hủy.',
  INVALID: 'Mã vé không hợp lệ.',
  EVENT_UNAVAILABLE: 'Sự kiện hiện không cho phép check-in.',
  CHECKED_IN: 'Check-in thành công.',
  GATE_UNAVAILABLE: 'Cổng bị đóng, chưa chọn cổng hoặc không được phép vào khu vực này.',
  QR_EXPIRED: 'QR đã hết hạn hoặc đã được cấp lại. Vui lòng mở vé mới nhất.',
  MANUAL_DISABLED: 'Sự kiện yêu cầu QR động. Nhập mã thủ công không được phép.',
  REFUND_PENDING: 'Vé đang trong quy trình hoàn tiền và tạm ngừng check-in.',
};
export function admissionOutcome(
  ticket: { eventId: string; status: string } | null,
  eventId: string,
  open: boolean,
): AdmissionOutcome {
  if (!open) return 'EVENT_UNAVAILABLE';
  if (!ticket) return 'INVALID';
  if (ticket.eventId !== eventId) return 'WRONG_EVENT';
  if (ticket.status === 'USED') return 'ALREADY_USED';
  if (ticket.status === 'CANCELLED') return 'CANCELLED';
  return ticket.status === 'VALID' ? 'VALID' : 'INVALID';
}
