'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { IScannerControls } from '@zxing/browser';
import type { z } from 'zod';
import { apiGet, apiRequest } from '@/lib/api-client';
import { admissionSchema, attendanceSchema } from '@/lib/reporting';
import { scannerConfigSchema, selectClass } from '@/lib/operations';
import { dateTime } from '@/lib/events';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { QueryNotice } from '@/components/events/event-detail';
import { MetricGrid, AttendanceChart } from '@/components/analytics/report-widgets';
import { GuestList } from '@/components/operations/guest-list';
import { useAttendance } from './use-attendance';
type Result = z.infer<typeof admissionSchema>;
export function StaffScanner({ eventId }: { eventId: string }) {
  const cache = useQueryClient();
  const [result, setResult] = useState<Result | null>(null),
    [verified, setVerified] = useState<{ credential: string; gateId: string } | null>(null);
  const [credential, setCredential] = useState(''),
    [gateId, setGateId] = useState(''),
    [error, setError] = useState('');
  const [camera, setCamera] = useState(false),
    [cameraError, setCameraError] = useState(''),
    [starting, setStarting] = useState(false);
  const [auto, setAuto] = useState(false),
    [sound, setSound] = useState(true),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(true);
  const video = useRef<HTMLVideoElement>(null),
    controls = useRef<IScannerControls | null>(null),
    alive = useRef(true);
  const locked = useRef(false),
    generation = useRef(0),
    lastScan = useRef({ value: '', at: 0 });
  const cooldown = useRef<ReturnType<typeof setTimeout> | null>(null),
    audio = useRef<AudioContext | null>(null);
  const options = useRef({ auto, sound, gateId });
  useEffect(() => {
    options.current = { auto, sound, gateId };
  }, [auto, sound, gateId]);
  const scanHandler = useRef<(code: string) => void>(() => {});
  const stopCapture = useCallback(() => {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
  }, []);
  const stats = useQuery({
    queryKey: ['staff', 'stats', eventId],
    queryFn: () => apiGet(`/check-in/events/${eventId}/stats`, attendanceSchema),
    refetchInterval: 5000,
    retry: false,
  });
  const config = useQuery({
    queryKey: ['staff', 'config', eventId],
    queryFn: () => apiGet(`/check-in/events/${eventId}/config`, scannerConfigSchema),
    refetchInterval: 15000,
    retry: false,
  });
  useAttendance(eventId);
  useEffect(() => {
    alive.current = true;
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      alive.current = false;
      stopCapture();
      if (cooldown.current) clearTimeout(cooldown.current);
      void audio.current?.close();
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, [stopCapture]);
  useEffect(() => {
    if (stats.isError || config.isError) controls.current?.stop();
  }, [stats.isError, config.isError]);
  function feedback(success: boolean) {
    if (!options.current.sound) return;
    if (navigator.vibrate) navigator.vibrate(success ? 70 : [70, 50, 100]);
    const context = audio.current;
    if (!context || context.state === 'closed') return;
    const oscillator = context.createOscillator(),
      gain = context.createGain();
    oscillator.frequency.value = success ? 880 : 220;
    gain.gain.value = 0.08;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.15);
  }
  function resume() {
    if (cooldown.current) clearTimeout(cooldown.current);
    locked.current = false;
    setVerified(null);
    setResult(null);
    setError('');
    setCredential('');
  }
  function releaseLater() {
    cooldown.current = setTimeout(() => {
      if (alive.current) {
        locked.current = false;
        setVerified(null);
      }
    }, 1500);
  }
  async function refresh() {
    await cache.invalidateQueries({ queryKey: ['staff'] });
    await cache.invalidateQueries({ queryKey: ['operations', 'guests', eventId] });
  }
  async function process(code: string) {
    if (locked.current || !code.trim() || !navigator.onLine) return;
    const frozen = { credential: code.trim(), gateId: options.current.gateId },
      autoConfirm = options.current.auto;
    if (config.data?.gates.length && !frozen.gateId) {
      setError('Chọn cổng trước khi kiểm tra vé.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setResult(null);
    setError('');
    setVerified(null);
    setCredential(frozen.credential);
    try {
      let data = await apiRequest('POST', '/check-in/verify', admissionSchema, {
        eventId,
        credential: frozen.credential,
        ...(frozen.gateId ? { gateId: frozen.gateId } : {}),
      });
      if (autoConfirm && data.outcome === 'VALID') {
        data = await apiRequest('POST', '/check-in/confirm', admissionSchema, {
          eventId,
          credential: frozen.credential,
          ...(frozen.gateId ? { gateId: frozen.gateId } : {}),
        });
        await refresh();
      }
      if (!alive.current) return;
      setResult(data);
      setVerified(frozen);
      feedback(['VALID', 'CHECKED_IN'].includes(data.outcome));
    } catch (e) {
      if (alive.current) {
        setError(e instanceof Error ? e.message : 'Không xác minh được vé.');
        feedback(false);
      }
    } finally {
      if (alive.current) {
        setBusy(false);
        if (autoConfirm) releaseLater();
      }
    }
  }
  useEffect(() => {
    scanHandler.current = (code) => {
      const now = Date.now(),
        same = lastScan.current.value === code;
      if (locked.current || (same && now - lastScan.current.at < 1500)) {
        if (same) lastScan.current.at = now;
        return;
      }
      lastScan.current = { value: code, at: now };
      void process(code);
    };
  });
  async function confirm() {
    if (!verified || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await apiRequest('POST', '/check-in/confirm', admissionSchema, {
        eventId,
        credential: verified.credential,
        ...(verified.gateId ? { gateId: verified.gateId } : {}),
      });
      if (alive.current) {
        setResult(data);
        feedback(true);
      }
      await refresh();
    } catch (e) {
      if (alive.current) {
        setResult(null);
        setError(e instanceof Error ? e.message : 'Chưa xác nhận vào cổng.');
        feedback(false);
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera cần HTTPS (hoặc localhost trên chính thiết bị). Bạn có thể nhập mã nếu sự kiện cho phép.',
      );
      return;
    }
    if (config.data?.gates.length && !gateId) {
      setCameraError('Chọn cổng trước khi bật camera.');
      return;
    }
    setCameraError('');
    setCamera(true);
    setStarting(true);
    resume();
    lastScan.current = { value: '', at: 0 };
    const current = ++generation.current;
    try {
      try {
        if (!audio.current && typeof AudioContext !== 'undefined')
          audio.current = new AudioContext();
        void audio.current?.resume().catch(() => {});
      } catch {
        /* Audio support must not prevent camera access. */
      }
      const [{ BrowserQRCodeReader }, { default: jsQR }] = await Promise.all([
        import('@zxing/browser'),
        import('jsqr'),
      ]);
      if (!alive.current || current !== generation.current) return;
      const reader = new BrowserQRCodeReader();
      const fallbackCanvas = document.createElement('canvas');
      const fallbackContext = fallbackCanvas.getContext('2d', { willReadFrequently: true });
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        video.current!,
        (value) => {
          if (!alive.current || current !== generation.current) return;
          if (value) {
            scanHandler.current(value.getText());
            return;
          }
          const preview = video.current;
          if (!preview?.videoWidth || !preview.videoHeight || !fallbackContext) return;
          const scale = Math.min(1, 960 / Math.max(preview.videoWidth, preview.videoHeight));
          fallbackCanvas.width = Math.round(preview.videoWidth * scale);
          fallbackCanvas.height = Math.round(preview.videoHeight * scale);
          fallbackContext.drawImage(preview, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
          const pixels = fallbackContext.getImageData(
            0,
            0,
            fallbackCanvas.width,
            fallbackCanvas.height,
          );
          const decoded = jsQR(pixels.data, pixels.width, pixels.height, {
            inversionAttempts: 'attemptBoth',
          });
          if (decoded) scanHandler.current(decoded.data);
        },
      );
      if (!alive.current || current !== generation.current) scanner.stop();
      else controls.current = scanner;
    } catch {
      if (alive.current && current === generation.current) {
        setCamera(false);
        setCameraError('Không mở được camera. Kiểm tra quyền camera và thử lại.');
      }
    } finally {
      if (alive.current && current === generation.current) setStarting(false);
    }
  }
  function stopCamera() {
    stopCapture();
    setCamera(false);
    setStarting(false);
  }
  if (stats.isError || config.isError || !stats.data || !config.data)
    return (
      <QueryNotice
        pending={stats.isPending || config.isPending}
        error={stats.error ?? config.error}
        retry={() => {
          void stats.refetch();
          void config.refetch();
        }}
      />
    );
  const settings = config.data;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Quét vé vào cổng</h1>
        <p className="mt-3 font-semibold text-primary">{settings.title}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          {dateTime(settings.opensAt)} → {dateTime(settings.closesAt)} ·{' '}
          {settings.dynamicQrEnabled ? 'QR động' : 'QR thường'}
        </p>
      </div>
      {!online && (
        <p role="alert" className="rounded-xl border border-warning p-4 text-sm text-warning">
          Đang mất kết nối. Chỉ cho khách vào sau khi máy chủ xác nhận thành công.
        </p>
      )}
      <MetricGrid
        compact
        items={[
          { label: 'Tổng vé hợp lệ', value: stats.data.totalTickets },
          { label: 'Đã check-in', value: stats.data.checkedIn },
          { label: 'Chưa check-in', value: stats.data.remaining },
        ]}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card className="space-y-5">
          <h2 className="text-xl font-semibold">Xác minh vé</h2>
          {!!settings.gates.length && (
            <label className="block space-y-2 text-sm">
              Cổng đang làm việc
              <select
                required
                disabled={busy || camera}
                className={selectClass}
                value={gateId}
                onChange={(e) => {
                  setGateId(e.target.value);
                  resume();
                }}
              >
                <option value="">Chọn cổng</option>
                {settings.gates.map((g) => (
                  <option key={g.id} value={g.id} disabled={!g.enabled}>
                    {g.name}
                    {!g.enabled ? ' (Đã đóng)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={auto}
              disabled={busy}
              onChange={(e) => {
                setAuto(e.target.checked);
                resume();
              }}
            />
            <span>
              Tự động xác nhận vé hợp lệ
              <span className="mt-1 block text-xs text-muted-foreground">
                Quét thành công sẽ sử dụng vé ngay; camera tiếp tục cho khách tiếp theo.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />
            Âm thanh và rung phản hồi
          </label>
          <video
            ref={video}
            playsInline
            muted
            className={camera ? 'aspect-video w-full rounded-xl bg-black' : 'hidden'}
            aria-label="Camera quét QR"
          />
          {camera ? (
            <Button variant="outline" onClick={stopCamera}>
              {starting ? 'Hủy mở camera' : 'Dừng camera'}
            </Button>
          ) : (
            <Button disabled={busy || !online} onClick={() => void startCamera()}>
              Bật camera quét QR
            </Button>
          )}
          {cameraError && (
            <p role="alert" className="text-sm text-warning">
              {cameraError}
            </p>
          )}
          {settings.manualCodeAllowed && !settings.dynamicQrEnabled ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                locked.current = false;
                void process(credential);
              }}
              className="space-y-3"
            >
              <label htmlFor="credential" className="text-sm font-medium">
                Mã vé hoặc dữ liệu QR
              </label>
              <Input
                id="credential"
                required
                maxLength={256}
                value={credential}
                disabled={busy}
                onChange={(e) => {
                  setCredential(e.target.value);
                  setResult(null);
                  setVerified(null);
                  setError('');
                }}
              />
              <Button variant="outline" disabled={busy || !online}>
                {busy ? 'Đang xác minh…' : 'Kiểm tra vé'}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">
              Sự kiện yêu cầu quét QR. Trường hợp khách cần hỗ trợ, liên hệ quản lý cổng để đối
              chiếu và ghi lý do.
            </p>
          )}
        </Card>
        <Card className="space-y-4">
          <h2 className="text-xl font-semibold">Kết quả xác minh</h2>
          {busy && (
            <p role="status" className="text-sm">
              Đang kiểm tra với máy chủ…
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-danger/10 p-4 text-danger">
              {error}
            </p>
          )}
          {result && (
            <>
              <p
                role="status"
                className={`rounded-xl p-4 font-semibold ${['VALID', 'CHECKED_IN'].includes(result.outcome) ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}
              >
                {result.message}
              </p>
              {result.ticket && (
                <div className="space-y-2">
                  <p className="break-all text-xs">{result.ticket.code}</p>
                  <p className="text-xl font-bold">
                    {result.ticket.section} · Ghế {result.ticket.seatCode}
                  </p>
                  {result.ticket.checkedInAt && (
                    <p className="text-sm">Thời gian vào: {dateTime(result.ticket.checkedInAt)}</p>
                  )}
                </div>
              )}
              {result.outcome === 'VALID' && !auto && (
                <Button
                  className="w-full"
                  disabled={busy || !online}
                  onClick={() => void confirm()}
                >
                  Xác nhận vào cổng
                </Button>
              )}
            </>
          )}
          {!result && !error && !busy && (
            <p className="text-sm text-muted-foreground">
              Quét QR hoặc nhập mã để kiểm tra. Ở chế độ thủ công, xác minh chưa sử dụng vé.
            </p>
          )}
          {!auto && (result || error) && (
            <Button variant="outline" disabled={busy} onClick={resume}>
              Quét khách tiếp theo
            </Button>
          )}
          {camera && (
            <p className="text-xs text-muted-foreground">
              {auto
                ? 'Camera quét liên tục, tự tiếp tục sau mỗi kết quả.'
                : 'Camera giữ mở; bấm Quét khách tiếp theo để tiếp tục.'}
            </p>
          )}
        </Card>
      </div>
      <AttendanceChart data={stats.data.hourly} />
      <GuestList eventId={eventId} />
    </div>
  );
}
