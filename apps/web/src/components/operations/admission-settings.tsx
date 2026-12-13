'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api-client';
import { settingsSchema, vietnamInput, vietnamIso } from '@/lib/operations';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
type Settings = z.infer<typeof settingsSchema>;
export function AdmissionSettings({ data }: { data: Settings }) {
  const cache = useQueryClient();
  const [opensAt, setOpens] = useState(vietnamInput(data.opensAt)),
    [closesAt, setCloses] = useState(vietnamInput(data.closesAt));
  const [dynamic, setDynamic] = useState(data.dynamicQrEnabled),
    [manual, setManual] = useState(data.manualCodeAllowed);
  const save = useMutation({
    mutationFn: () =>
      apiRequest('PATCH', `/operations/events/${data.eventId}/settings`, settingsSchema, {
        opensAt: vietnamIso(opensAt),
        closesAt: vietnamIso(closesAt),
        dynamicQrEnabled: dynamic,
        manualCodeAllowed: manual,
      }),
    onSuccess: async () => {
      toast.success('Đã lưu giờ cổng và chính sách mã vé.');
      await cache.invalidateQueries({ queryKey: ['operations'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className="space-y-5">
      <h2 className="text-xl font-semibold">Giờ vào cổng & bảo vệ vé</h2>
      <p className="text-sm text-muted-foreground">
        Giờ Việt Nam (UTC+7). Ngoài khoảng này, máy chủ từ chối check-in ở mọi cổng.
      </p>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            Mở cổng
            <Input
              required
              type="datetime-local"
              value={opensAt}
              onChange={(e) => setOpens(e.target.value)}
            />
          </label>
          <label className="space-y-2 text-sm">
            Đóng cổng
            <Input
              required
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setCloses(e.target.value)}
            />
          </label>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={dynamic}
            onChange={(e) => {
              setDynamic(e.target.checked);
              if (e.target.checked) setManual(false);
            }}
            className="mt-1"
          />
          <span>
            QR động, thay mã mỗi 30 giây
            <span className="mt-1 block text-xs text-muted-foreground">
              Khách mở vé trên website để lấy QR mới. Ảnh chụp cũ sẽ hết hạn; vẫn cần kết nối máy
              chủ khi quét.
            </span>
          </span>
        </label>
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={manual}
            disabled={dynamic}
            onChange={(e) => setManual(e.target.checked)}
          />
          Cho phép nhập mã vé thủ công
        </label>
        <Button disabled={save.isPending}>Lưu cấu hình vào cổng</Button>
      </form>
    </Card>
  );
}
export function GateManager({ data }: { data: Settings }) {
  const [editing, setEditing] = useState<string | null>(null),
    [name, setName] = useState(''),
    [enabled, setEnabled] = useState(true),
    [sections, setSections] = useState<string[]>([]);
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      apiRequest(
        editing ? 'PATCH' : 'POST',
        `/operations/events/${data.eventId}/gates${editing ? '/' + editing : ''}`,
        settingsSchema,
        { name, enabled, sectionIds: sections },
      ),
    onSuccess: async () => {
      setEditing(null);
      setName('');
      setSections([]);
      setEnabled(true);
      toast.success('Đã lưu cổng.');
      await cache.invalidateQueries({ queryKey: ['operations'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Card className="space-y-5">
      <h2 className="text-xl font-semibold">Cổng soát vé</h2>
      <p className="text-sm text-muted-foreground">
        Cổng không chọn khu vực sẽ nhận mọi khu. Khi đã tạo cổng, nhân viên bắt buộc chọn cổng trước
        khi quét. Tắt cổng để ngừng nhận khách; lịch sử được giữ lại.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {data.gates.map((g) => (
          <div key={g.id} className="rounded-xl border p-4">
            <p className="font-semibold">
              {g.name} · {g.enabled ? 'Đang bật' : 'Đã tắt'}
            </p>
            <p className="my-2 text-xs text-muted-foreground">
              {g.sectionIds.length
                ? data.sections
                    .filter((s) => g.sectionIds.includes(s.id))
                    .map((s) => s.name)
                    .join(', ')
                : 'Mọi khu vực'}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setEditing(g.id);
                setName(g.name);
                setEnabled(g.enabled);
                setSections(g.sectionIds);
              }}
            >
              Sửa cổng {g.name}
            </Button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <label className="block space-y-2 text-sm">
          {editing ? 'Sửa tên cổng' : 'Tên cổng mới'}
          <Input
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Cổng A / VIP"
          />
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm">Khu vực được vào</legend>
          <div className="flex flex-wrap gap-4">
            {data.sections.map((s) => (
              <label className="flex items-center gap-2 text-sm" key={s.id}>
                <input
                  type="checkbox"
                  checked={sections.includes(s.id)}
                  onChange={(e) =>
                    setSections(
                      e.target.checked ? [...sections, s.id] : sections.filter((id) => id !== s.id),
                    )
                  }
                />
                {s.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Cổng đang hoạt động
        </label>
        <div className="flex gap-3">
          <Button disabled={save.isPending}>{editing ? 'Lưu thay đổi cổng' : 'Tạo cổng'}</Button>
          {editing && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditing(null);
                setName('');
                setSections([]);
                setEnabled(true);
              }}
            >
              Hủy sửa
            </Button>
          )}
        </div>
      </form>
      <h3 className="border-t pt-5 font-semibold">Phân công cổng cho nhân viên</h3>
      {!data.assignments.length && (
        <p className="text-sm text-muted-foreground">
          Phân công STAFF ở trang quản lý sự kiện trước.
        </p>
      )}
      {data.assignments.map((a) => (
        <StaffGates
          key={`${a.user.id}:${a.gateIds.join(',')}:${data.gates.length}`}
          data={data}
          assignment={a}
        />
      ))}
    </Card>
  );
}
function StaffGates({
  data,
  assignment,
}: {
  data: Settings;
  assignment: Settings['assignments'][number];
}) {
  const [gateIds, setGateIds] = useState(assignment.gateIds),
    cache = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      apiRequest(
        'PATCH',
        `/operations/events/${data.eventId}/staff/${assignment.user.id}/gates`,
        settingsSchema,
        { gateIds },
      ),
    onSuccess: async () => {
      toast.success('Đã cập nhật phân công cổng.');
      await cache.invalidateQueries({ queryKey: ['operations'] });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <p className="text-sm font-medium">
        {assignment.user.name} · {assignment.user.email}
      </p>
      <p className="text-xs text-muted-foreground">
        Không chọn cổng cụ thể = được làm tại mọi cổng.
      </p>
      <div className="flex flex-wrap gap-4">
        {data.gates.map((g) => (
          <label key={g.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={gateIds.includes(g.id)}
              onChange={(e) =>
                setGateIds(
                  e.target.checked ? [...gateIds, g.id] : gateIds.filter((id) => id !== g.id),
                )
              }
            />
            {g.name}
          </label>
        ))}
      </div>
      <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
        Lưu cổng cho {assignment.user.name}
      </Button>
    </div>
  );
}
