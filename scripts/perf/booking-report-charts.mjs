import { formatUtc7TimeOnly } from './booking-report-evidence.mjs';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmt(val, digits = 1) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
  const n = Number(val);
  return digits === 0 ? Math.round(n).toLocaleString('vi-VN') : n.toFixed(digits);
}

function renderEmptyBox({ title, subtitle, expectedPath, width = 700, height = 148 }) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escXml(title)}">
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2" stroke-dasharray="6 4"/>
  <text x="${width / 2}" y="48" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="12.5" font-weight="700" fill="#334155">${escXml(title)}</text>
  <text x="${width / 2}" y="72" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="10.5" fill="#64748B">${escXml(subtitle)}</text>
  <rect x="${width / 2 - 200}" y="90" width="400" height="26" rx="5" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="1"/>
  <text x="${width / 2}" y="107" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="10" fill="#1D4ED8">Chưa có dữ liệu thực: ${escXml(expectedPath)}</text>
</svg>`.trim();
}

/**
 * Chart 1: Distributed Public HTML Web 5s Timeseries (Combined RPS & p95 latency).
 */
export function renderWebTimeseriesChart(web) {
  const rows = (web?.timeseries || []).filter(
    (r) => Number.isFinite(Number(r.combined_rps)) || Number.isFinite(Number(r.p95_ms)),
  );
  if (rows.length < 2) {
    return renderEmptyBox({
      title: 'Biểu đồ 1 — Web phân tán công khai (HTML-only): RPS tổng hợp & độ trễ p95 theo cửa sổ 5 giây',
      subtitle: 'Biểu đồ vector được vẽ trực tiếp từ chuỗi thời gian 5 giây thực tế (không dùng số liệu giả lập).',
      expectedPath: 'docs/evidence/booking-2000/web/timeseries_5s.json',
    });
  }

  const width = 700;
  const height = 240;
  const pad = { top: 42, right: 56, bottom: 44, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxRps = Math.max(10, ...rows.map((r) => Number(r.combined_rps) || 0)) * 1.15;
  const maxP95 = Math.max(50, ...rows.map((r) => Number(r.p95_ms) || 0)) * 1.15;

  const xScale = (i) => pad.left + (i / (rows.length - 1)) * plotW;
  const yRps = (v) => pad.top + plotH - (v / maxRps) * plotH;
  const yP95 = (v) => pad.top + plotH - (v / maxP95) * plotH;

  const rpsPoints = rows.map((r, i) => `${xScale(i).toFixed(1)},${yRps(Number(r.combined_rps) || 0).toFixed(1)}`).join(' ');
  const p95Points = rows.map((r, i) => `${xScale(i).toFixed(1)},${yP95(Number(r.p95_ms) || 0).toFixed(1)}`).join(' ');

  const grids = [];
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH * i) / 4;
    const rpsVal = maxRps * (1 - i / 4);
    const p95Val = maxP95 * (1 - i / 4);
    grids.push(`
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>
      <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="9" fill="#2563EB">${fmt(rpsVal, 0)}</text>
      <text x="${width - pad.right + 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="start" font-family="Noto Sans Mono, monospace" font-size="9" fill="#D97706">${fmt(p95Val, 0)}</text>
    `);
  }

  const labelStep = Math.max(1, Math.floor(rows.length / 6));
  const xLabels = [];
  for (let i = 0; i < rows.length; i += labelStep) {
    const x = xScale(i);
    const lbl = formatUtc7TimeOnly(rows[i].ts_utc);
    xLabels.push(`<text x="${x.toFixed(1)}" y="${height - 16}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.5" fill="#64748B">${escXml(lbl)}</text>`);
  }

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ Web phân tán HTML-only">
  <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="${pad.left}" y="20" font-family="Noto Sans, sans-serif" font-size="11.5" font-weight="700" fill="#0F172A">Biểu đồ 1 — Web phân tán công khai (chỉ HTML): RPS tổng hợp &amp; độ trễ p95 (cửa sổ 5s, UTC+7)</text>
  <g font-family="Noto Sans, sans-serif" font-size="9.5">
    <line x1="${pad.left}" y1="32" x2="${pad.left + 16}" y2="32" stroke="#2563EB" stroke-width="2.2"/>
    <text x="${pad.left + 20}" y="35" fill="#334155">RPS tổng hợp (trục trái)</text>
    <line x1="${pad.left + 170}" y1="32" x2="${pad.left + 186}" y2="32" stroke="#D97706" stroke-width="2.2" stroke-dasharray="5 3"/>
    <text x="${pad.left + 190}" y="35" fill="#334155">Độ trễ p95 (ms, trục phải)</text>
  </g>
  ${grids.join('')}
  <polyline fill="none" stroke="#2563EB" stroke-width="2.2" points="${rpsPoints}"/>
  <polyline fill="none" stroke="#D97706" stroke-width="2.0" stroke-dasharray="5 3" points="${p95Points}"/>
  ${xLabels.join('')}
</svg>`.trim();
}

/**
 * Chart 2: Local 2,000-account & Race Latency Comparison (p50 / p95 / max ms).
 */
export function renderLocalLatencyChart({ queue, room, race }) {
  const items = [];
  if (queue?.summary?.overallJoin?.latencyMs) {
    const l = queue.summary.overallJoin.latencyMs;
    items.push({
      label: 'Queue Join (2.000 TK)',
      p50: Number(l.p50),
      p95: Number(l.p95),
      max: Number(l.max),
    });
  }
  const roomTotals = room?.summary?.totals || room?.summary?.overall || null;
  if (roomTotals) {
    const o = roomTotals;
    if (Number.isFinite(Number(o.connectP50Ms))) {
      items.push({
        label: 'Socket Connect (2.000 TK)',
        p50: Number(o.connectP50Ms),
        p95: Number(o.connectP95Ms),
        max: Number(o.connectMaxMs),
      });
    }
    if (Number.isFinite(Number(o.joinAckP50Ms))) {
      items.push({
        label: 'Room Join ACK (2.000 TK)',
        p50: Number(o.joinAckP50Ms),
        p95: Number(o.joinAckP95Ms),
        max: Number(o.joinAckMaxMs),
      });
    }
  }
  if (race?.data?.scenarios?.singleSeatContention100?.holdLatency) {
    const h = race.data.scenarios.singleSeatContention100.holdLatency;
    items.push({
      label: 'Race Hold (100 -> 1 ghế)',
      p50: Number(h.p50Ms),
      p95: Number(h.p95Ms),
      max: Number(h.maxMs),
    });
  }
  if (race?.data?.scenarios?.multiSeatConcurrentCheckout?.webhookLatency) {
    const w = race.data.scenarios.multiSeatConcurrentCheckout.webhookLatency;
    items.push({
      label: 'Mock Webhook (10x2 ghế)',
      p50: Number(w.p50Ms),
      p95: Number(w.p95Ms),
      max: Number(w.maxMs),
    });
  }

  if (items.length === 0) {
    return renderEmptyBox({
      title: 'Biểu đồ 2 — So sánh độ trễ p50 / p95 / max (ms) các bài kiểm thử cục bộ đa luồng',
      subtitle: 'Tự động tổng hợp khi có dữ liệu thực từ queue/, room/, race/.',
      expectedPath: 'docs/evidence/booking-2000/{queue,room,race}/*.json',
    });
  }

  const width = 700;
  const rowH = 54;
  const pad = { top: 44, right: 70, bottom: 26, left: 175 };
  const height = pad.top + items.length * rowH + pad.bottom;
  const plotW = width - pad.left - pad.right;
  const maxMs = Math.max(10, ...items.map((it) => Math.max(it.p50 || 0, it.p95 || 0, it.max || 0))) * 1.12;
  const xScale = (v) => pad.left + (Math.max(0, v) / maxMs) * plotW;

  const rowsSvg = items
    .map((it, idx) => {
      const y = pad.top + idx * rowH;
      const wMax = Math.max(2, xScale(it.max) - pad.left);
      const wP95 = Math.max(2, xScale(it.p95) - pad.left);
      const wP50 = Math.max(2, xScale(it.p50) - pad.left);
      return `
        <text x="${pad.left - 8}" y="${y + 18}" text-anchor="end" font-family="Noto Sans, sans-serif" font-size="9.5" font-weight="600" fill="#1E293B">${escXml(it.label)}</text>
        <rect x="${pad.left}" y="${y + 5}" width="${wMax.toFixed(1)}" height="8" rx="3" fill="#FCA5A5"/>
        <rect x="${pad.left}" y="${y + 15}" width="${wP95.toFixed(1)}" height="8" rx="3" fill="#F59E0B"/>
        <rect x="${pad.left}" y="${y + 25}" width="${wP50.toFixed(1)}" height="8" rx="3" fill="#2563EB"/>
        <text x="${width - 16}" y="${y + 47}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8.5" fill="#475569">p50=${fmt(it.p50, 1)} | p95=${fmt(it.p95, 1)} | max=${fmt(it.max, 1)} ms</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ so sánh độ trễ kiểm thử cục bộ">
  <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="16" y="20" font-family="Noto Sans, sans-serif" font-size="11.5" font-weight="700" fill="#0F172A">Độ trễ p50, p95 và cao nhất trong kiểm thử local (ms)</text>
  <g font-family="Noto Sans, sans-serif" font-size="9">
    <rect x="16" y="28" width="10" height="8" rx="2" fill="#2563EB"/><text x="30" y="35" fill="#334155">p50</text>
    <rect x="70" y="28" width="10" height="8" rx="2" fill="#F59E0B"/><text x="84" y="35" fill="#334155">p95</text>
    <rect x="124" y="28" width="10" height="8" rx="2" fill="#FCA5A5"/><text x="138" y="35" fill="#334155">max</text>
  </g>
  ${rowsSvg}
</svg>`.trim();
}

/**
 * Chart 3: Socket.IO 2,000-account Stage Ramp & Joined Connections.
 */
export function renderRoomStagesChart(room) {
  const stages = room?.stages || [];
  if (stages.length === 0) {
    return renderEmptyBox({
      title: 'Biểu đồ 3 — Tải tăng bậc phòng chọn ghế Socket.IO (2.000 tài khoản riêng biệt cục bộ)',
      subtitle: 'Hiển thị mục tiêu, đỉnh kết nối và đỉnh tham gia phòng theo từng bậc tải thực tế.',
      expectedPath: 'docs/evidence/booking-2000/room/stages.csv',
    });
  }

  const width = 700;
  const height = 225;
  const pad = { top: 42, right: 24, bottom: 44, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxY = Math.max(
    100,
    ...stages.map((s) =>
      Math.max(
        Number(s.target_sockets ?? s.targetSockets ?? 0),
        Number(s.peak_connected ?? s.peakConnected ?? 0),
        Number(s.peak_joined ?? s.peakJoined ?? 0),
      ),
    ),
  ) * 1.12;
  const yScale = (v) => pad.top + plotH - (v / maxY) * plotH;

  const groupW = plotW / stages.length;
  const barW = Math.min(28, groupW * 0.28);

  const bars = stages
    .map((s, idx) => {
      const cx = pad.left + idx * groupW + groupW / 2;
      const target = Number(s.target_sockets ?? s.targetSockets ?? 0);
      const conn = Number(s.peak_connected ?? s.peakConnected ?? 0);
      const joined = Number(s.peak_joined ?? s.peakJoined ?? 0);
      const name = s.stage_name ?? s.stageName ?? `S${idx + 1}`;
      const yT = yScale(target);
      const yC = yScale(conn);
      const yJ = yScale(joined);
      return `
        <rect x="${(cx - barW * 1.55).toFixed(1)}" y="${yT.toFixed(1)}" width="${barW.toFixed(1)}" height="${(pad.top + plotH - yT).toFixed(1)}" rx="2" fill="#CBD5E1"/>
        <rect x="${(cx - barW * 0.5).toFixed(1)}" y="${yC.toFixed(1)}" width="${barW.toFixed(1)}" height="${(pad.top + plotH - yC).toFixed(1)}" rx="2" fill="#2563EB"/>
        <rect x="${(cx + barW * 0.55).toFixed(1)}" y="${yJ.toFixed(1)}" width="${barW.toFixed(1)}" height="${(pad.top + plotH - yJ).toFixed(1)}" rx="2" fill="#059669"/>
        <text x="${cx.toFixed(1)}" y="${(Math.min(yC, yJ) - 5).toFixed(1)}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.5" font-weight="700" fill="#0F172A">${fmt(joined, 0)}</text>
        <text x="${cx.toFixed(1)}" y="${height - 16}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="9" fill="#334155">${escXml(name)}</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ tăng bậc Socket.IO 2.000 tài khoản">
  <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="${pad.left}" y="20" font-family="Noto Sans, sans-serif" font-size="11.5" font-weight="700" fill="#0F172A">Biểu đồ 3 — Tăng bậc kết nối &amp; vào phòng chọn ghế Socket.IO (cục bộ 2.000 tài khoản)</text>
  <g font-family="Noto Sans, sans-serif" font-size="9">
    <rect x="${pad.left}" y="27" width="10" height="8" rx="2" fill="#CBD5E1"/><text x="${pad.left + 14}" y="34" fill="#334155">Mục tiêu</text>
    <rect x="${pad.left + 80}" y="27" width="10" height="8" rx="2" fill="#2563EB"/><text x="${pad.left + 94}" y="34" fill="#334155">Đỉnh kết nối</text>
    <rect x="${pad.left + 185}" y="27" width="10" height="8" rx="2" fill="#059669"/><text x="${pad.left + 199}" y="34" fill="#334155">Đỉnh đã vào phòng</text>
  </g>
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#94A3B8" stroke-width="1"/>
  ${bars}
</svg>`.trim();
}

/**
 * Chart 4: AWS Synthetic Scale Lab — CloudWatch CPU (%) vs Desired/Running ECS Tasks.
 */
export function renderScaleTimelineChart(scale) {
  const rows = (scale?.timeline || []).filter((r) => Number.isFinite(Number(r.elapsed_s)));
  if (rows.length < 2) {
    return renderEmptyBox({
      title: 'Biểu đồ 4 — Thí nghiệm mở rộng tự động tổng hợp AWS ECS Fargate (CPU % & số Task)',
      subtitle: 'Hiển thị đường CPU CloudWatch so với ngưỡng 55% và bước mở rộng/thu hẹp 1 → 2 → 1 task.',
      expectedPath: 'docs/evidence/booking-2000/scale/scale-timeline.json',
    });
  }

  const width = 700;
  const height = 240;
  const pad = { top: 44, right: 54, bottom: 44, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxElapsed = Math.max(60, ...rows.map((r) => Number(r.elapsed_s) || 0));
  const maxCpu = Math.max(100, ...rows.map((r) => Number(r.latest_cw_cpu_avg) || 0));
  const maxTasks = Math.max(3, ...rows.map((r) => Math.max(Number(r.desired) || 0, Number(r.running) || 0)));

  const xScale = (sec) => pad.left + (sec / maxElapsed) * plotW;
  const yCpu = (v) => pad.top + plotH - (v / maxCpu) * plotH;
  const yTask = (v) => pad.top + plotH - (v / maxTasks) * plotH;

  const cpuRows = rows.filter((r) => r.latest_cw_cpu_avg !== null && r.latest_cw_cpu_avg !== '' && Number.isFinite(Number(r.latest_cw_cpu_avg)));
  const cpuPts = cpuRows.map((r) => `${xScale(Number(r.elapsed_s)).toFixed(1)},${yCpu(Number(r.latest_cw_cpu_avg)).toFixed(1)}`).join(' ');
  const desiredPts = rows.map((r) => `${xScale(Number(r.elapsed_s)).toFixed(1)},${yTask(Number(r.desired) || 0).toFixed(1)}`).join(' ');
  const runningPts = rows.map((r) => `${xScale(Number(r.elapsed_s)).toFixed(1)},${yTask(Number(r.running) || 0).toFixed(1)}`).join(' ');

  const targetCpu = Number(scale?.summary?.scaling_policy?.target_value ?? 55);
  const yTarget = yCpu(targetCpu);

  const grids = [0, 25, 50, 75, 100].map((v) => {
    const y = yCpu(v);
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>
      <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="9" fill="#DC2626">${v}%</text>
    `;
  });

  const taskTicks = [0, 1, 2, 3].filter((v) => v <= maxTasks).map((v) => {
    const y = yTask(v);
    return `<text x="${width - pad.right + 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="start" font-family="Noto Sans Mono, monospace" font-size="9" fill="#2563EB">${v} task</text>`;
  });

  const xTicks = [];
  for (let m = 0; m <= Math.ceil(maxElapsed / 60); m += Math.max(1, Math.ceil(maxElapsed / 360))) {
    const sec = m * 60;
    if (sec > maxElapsed) break;
    xTicks.push(`<text x="${xScale(sec).toFixed(1)}" y="${height - 16}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.5" fill="#64748B">+${m}p</text>`);
  }

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ thí nghiệm mở rộng tự động AWS ECS">
  <rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="${pad.left}" y="20" font-family="Noto Sans, sans-serif" font-size="11.5" font-weight="700" fill="#0F172A">Auto Scaling ECS thử nghiệm — CPU và số task</text>
  <g font-family="Noto Sans, sans-serif" font-size="9">
    <line x1="${pad.left}" y1="33" x2="${pad.left + 16}" y2="33" stroke="#DC2626" stroke-width="2.2"/><text x="${pad.left + 20}" y="36" fill="#334155">CPU CloudWatch (%)</text>
    <line x1="${pad.left + 145}" y1="33" x2="${pad.left + 161}" y2="33" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="4 3"/><text x="${pad.left + 165}" y="36" fill="#334155">Ngưỡng mục tiêu ${targetCpu}%</text>
    <line x1="${pad.left + 290}" y1="33" x2="${pad.left + 306}" y2="33" stroke="#2563EB" stroke-width="2"/><text x="${pad.left + 310}" y="36" fill="#334155">Desired</text>
    <line x1="${pad.left + 370}" y1="33" x2="${pad.left + 386}" y2="33" stroke="#059669" stroke-width="2.2"/><text x="${pad.left + 390}" y="36" fill="#334155">Running</text>
  </g>
  ${grids.join('')}
  ${taskTicks.join('')}
  <line x1="${pad.left}" y1="${yTarget.toFixed(1)}" x2="${width - pad.right}" y2="${yTarget.toFixed(1)}" stroke="#94A3B8" stroke-width="1.4" stroke-dasharray="4 3"/>
  <polyline fill="none" stroke="#2563EB" stroke-width="1.8" stroke-dasharray="4 2" points="${desiredPts}"/>
  <polyline fill="none" stroke="#059669" stroke-width="2.2" points="${runningPts}"/>
  ${cpuPts ? `<polyline fill="none" stroke="#DC2626" stroke-width="2.2" points="${cpuPts}"/>` : ''}
  ${xTicks.join('')}
</svg>`.trim();
}
