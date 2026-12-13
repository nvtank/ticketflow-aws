import { z } from 'zod';
import { apiGet } from './api-client';
import { paginationSchema } from './reporting';
export const gateSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  enabled: z.boolean(),
  sectionIds: z.array(z.uuid()),
});
export const settingsSchema = z.object({
  eventId: z.uuid(),
  title: z.string(),
  status: z.string(),
  opensAt: z.string(),
  closesAt: z.string(),
  dynamicQrEnabled: z.boolean(),
  manualCodeAllowed: z.boolean(),
  gates: z.array(gateSchema),
  sections: z.array(z.object({ id: z.uuid(), name: z.string() })),
  assignments: z.array(
    z.object({
      user: z.object({ id: z.uuid(), name: z.string(), email: z.string() }),
      gateIds: z.array(z.uuid()),
    }),
  ),
});
export const scannerConfigSchema = settingsSchema
  .pick({
    title: true,
    status: true,
    opensAt: true,
    closesAt: true,
    dynamicQrEnabled: true,
    manualCodeAllowed: true,
    gates: true,
  })
  .extend({ serverTime: z.string() });
export const guestsSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      orderId: z.uuid(),
      status: z.string(),
      seatCode: z.string(),
      section: z.string(),
      owner: z.object({ name: z.string(), email: z.string(), phone: z.string().nullable() }),
      refundStatus: z.string().nullable(),
      checkedInAt: z.string().nullable(),
      gate: z.string().nullable(),
      staff: z.string().nullable(),
      method: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
  pagination: paginationSchema,
});
export const reportSchema = z.object({
  eventId: z.uuid(),
  title: z.string(),
  from: z.string(),
  to: z.string(),
  serverTime: z.string(),
  totalTickets: z.number(),
  checkedIn: z.number(),
  notArrived: z.number(),
  finalized: z.boolean(),
  noShowRate: z.number().nullable(),
  grossRevenueVnd: z.number(),
  refundedVnd: z.number(),
  netRevenueVnd: z.number(),
  rows: z.array(z.object({ gate: z.string(), staff: z.string(), count: z.number() })),
  hourly: z.array(z.object({ label: z.string(), count: z.number() })),
  peak: z.object({ label: z.string(), count: z.number() }).nullable(),
});
export const refundsSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      orderId: z.uuid(),
      kind: z.enum(['ORDER', 'PAYMENT_EXCEPTION']),
      status: z.string(),
      amountVnd: z.number(),
      reason: z.string(),
      reviewNote: z.string().nullable(),
      paymentReference: z.string().nullable(),
      createdAt: z.string(),
      completedAt: z.string().nullable(),
      eventTitle: z.string(),
      customer: z.object({ name: z.string(), email: z.string() }),
    }),
  ),
  pagination: paginationSchema,
});
export const transfersSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      ticketId: z.uuid(),
      eventTitle: z.string(),
      seatCode: z.string(),
      status: z.string(),
      recipientEmail: z.string(),
      incoming: z.boolean(),
      expiresAt: z.string(),
      createdAt: z.string(),
    }),
  ),
  pagination: paginationSchema,
});
export const emailDeliveriesSchema = z.object({
  enabled: z.boolean(),
  items: z.array(
    z.object({
      id: z.uuid(),
      to: z.string(),
      subject: z.string(),
      status: z.string(),
      attempts: z.number(),
      lastError: z.string().nullable(),
      createdAt: z.string(),
      sentAt: z.string().nullable(),
      nextAttemptAt: z.string(),
    }),
  ),
  pagination: paginationSchema,
});
export const operationResult = z.object({ status: z.string() });
export const selectClass =
  'h-11 w-full rounded-xl border bg-background px-3 text-sm text-foreground';
export const textareaClass =
  'min-h-24 w-full rounded-xl border bg-background p-3 text-sm text-foreground';
export async function downloadCsv(path: string) {
  const data = await apiGet(path, z.object({ filename: z.string(), csv: z.string() }));
  const url = URL.createObjectURL(new Blob([data.csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = data.filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// datetime-local fields intentionally use Vietnam wall time, independent of browser timezone.
export const vietnamInput = (value: string) =>
  new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16);
export const vietnamIso = (value: string) => new Date(`${value}:00+07:00`).toISOString();
export const refundLabels: Record<string, string> = {
  REQUESTED: 'Chờ xét duyệt',
  APPROVED: 'Đã duyệt, chờ chuyển tiền',
  REJECTED: 'Từ chối',
  COMPLETED: 'Đã ghi nhận chuyển hoàn',
};
export const transferLabels: Record<string, string> = {
  PENDING: 'Chờ người nhận',
  ACCEPTED: 'Đã nhận vé',
  CANCELLED: 'Đã hủy lời mời',
  EXPIRED: 'Đã hết hạn',
};
