function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtNum(val, digits = 1) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (Math.abs(val) >= 1000 && digits === 0) return Math.round(val).toLocaleString('vi-VN');
  return Number(val).toFixed(digits);
}

function renderEmptyChartBox({ title, subtitle, expectedPath, width = 700, height = 165 }) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escapeXml(title)}">
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2" stroke-dasharray="6 4"/>
  <text x="${width / 2}" y="58" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="13" font-weight="700" fill="#334155">${escapeXml(title)}</text>
  <text x="${width / 2}" y="84" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="11" fill="#64748B">${escapeXml(subtitle)}</text>
  <rect x="${width / 2 - 190}" y="102" width="380" height="28" rx="5" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="1"/>
  <text x="${width / 2}" y="120" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="10.5" fill="#1D4ED8">Chờ dữ liệu thực: ${escapeXml(expectedPath)}</text>
</svg>`.trim();
}

/**
 * Chart 1: HTTP Latency Percentiles (avg, p50, p95, p99) across discovered HTTP test runs.
 */
export function renderHttpLatencyChart(httpTests, thresholds) {
  const validTests = (httpTests || []).filter(
    (t) =>
      t.latencyMs &&
      (t.latencyMs.avg !== null ||
        t.latencyMs.p50 !== null ||
        t.latencyMs.p95 !== null ||
        t.latencyMs.p99 !== null),
  );

  if (validTests.length === 0) {
    return renderEmptyChartBox({
      title: 'Biểu đồ 1 — Độ trễ HTTP theo phân vị (avg / p50 / p95 / p99)',
      subtitle: 'Biểu đồ vector sẽ được vẽ tự động khi có tệp kết quả JSON/k6/Artillery thực tế (không dùng dữ liệu giả lập).',
      expectedPath: 'docs/evidence/load-2000/run/*.json',
    });
  }

  const width = 700;
  const height = 270;
  const pad = { top: 44, right: 24, bottom: 54, left: 58 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const seriesMeta = [
    { key: 'avg', label: 'Trung bình (avg)', color: '#64748B' },
    { key: 'p50', label: 'p50 (trung vị)', color: '#2563EB' },
    { key: 'p95', label: 'p95', color: '#D97706' },
    { key: 'p99', label: 'p99', color: '#DC2626' },
  ];

  let maxVal = 100;
  for (const t of validTests) {
    for (const s of seriesMeta) {
      const v = t.latencyMs[s.key];
      if (v !== null && v > maxVal) maxVal = v;
    }
  }
  const yMax = Math.ceil((maxVal * 1.18) / 100) * 100;
  const yScale = (v) => pad.top + plotH - (v / yMax) * plotH;

  const gridLines = [];
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = (yMax / ticks) * i;
    const y = yScale(val);
    gridLines.push(`
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>
      <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="9.5" fill="#64748B">${Math.round(val)}</text>
    `);
  }

  const groupW = plotW / validTests.length;
  const barW = Math.min(28, (groupW * 0.72) / seriesMeta.length);
  const bars = [];

  validTests.forEach((t, gIdx) => {
    const cx = pad.left + gIdx * groupW + groupW / 2;
    const startX = cx - (barW * seriesMeta.length + (seriesMeta.length - 1) * 4) / 2;

    seriesMeta.forEach((s, sIdx) => {
      const val = t.latencyMs[s.key];
      if (val === null || val === undefined) return;
      const x = startX + sIdx * (barW + 4);
      const y = yScale(val);
      const h = Math.max(1, pad.top + plotH - y);
      bars.push(`
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${s.color}"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.5" fill="#1E293B">${Math.round(val)}</text>
      `);
    });

    const shortName = t.name.length > 26 ? `${t.name.slice(0, 24)}…` : t.name;
    const subLabel = t.vusMax ? `${t.vusMax} VUs · ${t.rps ? `${fmtNum(t.rps, 1)} req/s` : ''}` : '';
    bars.push(`
      <text x="${cx.toFixed(1)}" y="${pad.top + plotH + 17}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="10" font-weight="600" fill="#1E293B">${escapeXml(shortName)}</text>
      ${subLabel ? `<text x="${cx.toFixed(1)}" y="${pad.top + plotH + 31}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.8" fill="#64748B">${escapeXml(subLabel)}</text>` : ''}
    `);
  });

  // No artificial threshold line; driver p95 abort is 3000 ms (far above observed max)
  const thresholdSvg = '';

  // Legend
  const legend = seriesMeta
    .map((s, idx) => {
      const lx = pad.left + idx * 140;
      return `
        <rect x="${lx}" y="14" width="10" height="10" rx="2" fill="${s.color}"/>
        <text x="${lx + 15}" y="22.5" font-family="Noto Sans, sans-serif" font-size="9.5" fill="#334155">${escapeXml(s.label)}</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ độ trễ HTTP theo phân vị">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  ${legend}
  <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" transform="rotate(-90 16 ${pad.top + plotH / 2})" font-family="Noto Sans, sans-serif" font-size="9.5" fill="#475569">Độ trễ (ms)</text>
  ${gridLines.join('')}
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#94A3B8" stroke-width="1.1"/>
  ${bars.join('')}
  ${thresholdSvg}
</svg>`.trim();
}

/**
 * Chart 1B: HTTP Time-Series (5s buckets from timeseries_5s.csv):
 * Panel A: RPS & Target VUs over elapsed_s
 * Panel B: p95 Latency (ms) & Error Rate (%) over elapsed_s
 */
export function renderHttpTimeseriesChart(httpTests) {
  // Prefer the full run (most timeseries points)
  const candidates = (httpTests || []).filter(
    (t) => Array.isArray(t.timeseries) && t.timeseries.length >= 3,
  );
  if (candidates.length === 0) {
    return renderEmptyChartBox({
      title: 'Biểu đồ 1B — Diễn biến tải HTTP theo thời gian (RPS / p95 / Tỷ lệ lỗi)',
      subtitle: 'Biểu đồ chuỗi thời gian 5 giây sẽ được vẽ tự động từ tệp timeseries_5s.csv thực tế.',
      expectedPath: 'docs/evidence/load-2000/run/timeseries_5s.csv',
    });
  }

  const run = [...candidates].sort((a, b) => b.timeseries.length - a.timeseries.length)[0];
  const pts = run.timeseries.filter((p) => p.elapsedSec !== null);
  const width = 700;
  const panelW = (width - 14) / 2;
  const height = 195;
  const pad = { top: 34, right: 36, bottom: 30, left: 42 };
  const pw = panelW - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const maxElapsed = Math.max(...pts.map((p) => p.elapsedSec), 1);
  const xPos = (ox, sec) => ox + pad.left + (sec / maxElapsed) * pw;

  // Panel A: RPS (left axis, blue) & Target VUs (right axis, slate dashed)
  const oxA = 0;
  const maxRps = Math.max(...pts.map((p) => p.rps || 0), 10) * 1.15;
  const maxVus = Math.max(...pts.map((p) => p.targetVus || 0), 100);
  const rpsPoly = pts
    .filter((p) => p.rps !== null)
    .map((p) => `${xPos(oxA, p.elapsedSec).toFixed(1)},${(pad.top + ph - (p.rps / maxRps) * ph).toFixed(1)}`)
    .join(' ');
  const vusPoly = pts
    .filter((p) => p.targetVus !== null)
    .map((p) => `${xPos(oxA, p.elapsedSec).toFixed(1)},${(pad.top + ph - (p.targetVus / maxVus) * ph).toFixed(1)}`)
    .join(' ');

  // Panel B: p95 ms (left axis, amber) & Error Rate % (right axis, red)
  const oxB = panelW + 14;
  const maxP95 = Math.max(...pts.map((p) => p.p95Ms || 0), 200) * 1.15;
  const maxErr = Math.max(...pts.map((p) => p.errorRatePct || 0), 5) * 1.15;
  const p95Poly = pts
    .filter((p) => p.p95Ms !== null)
    .map((p) => `${xPos(oxB, p.elapsedSec).toFixed(1)},${(pad.top + ph - (p.p95Ms / maxP95) * ph).toFixed(1)}`)
    .join(' ');
  const errPoly = pts
    .filter((p) => p.errorRatePct !== null)
    .map((p) => `${xPos(oxB, p.elapsedSec).toFixed(1)},${(pad.top + ph - (p.errorRatePct / maxErr) * ph).toFixed(1)}`)
    .join(' ');

  const xTicks = [0, Math.round(maxElapsed / 2), Math.round(maxElapsed)];
  const renderXTicks = (ox) =>
    xTicks
      .map(
        (sec) =>
          `<text x="${xPos(ox, sec).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8" fill="#64748B">${sec}s</text>`,
      )
      .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ diễn biến tải HTTP theo thời gian">
  <!-- Panel A -->
  <rect x="${oxA + 0.5}" y="0.5" width="${panelW - 1}" height="${height - 1}" rx="7" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="${oxA + 10}" y="17" font-family="Noto Sans, sans-serif" font-size="9.5" font-weight="700" fill="#1E293B">Thông lượng (req/s) &amp; Mục tiêu VUs</text>
  <line x1="${oxA + pad.left}" y1="${pad.top}" x2="${oxA + panelW - pad.right}" y2="${pad.top}" stroke="#F1F5F9"/>
  <line x1="${oxA + pad.left}" y1="${pad.top + ph}" x2="${oxA + panelW - pad.right}" y2="${pad.top + ph}" stroke="#94A3B8"/>
  <text x="${oxA + pad.left - 5}" y="${pad.top + 4}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8" fill="#1D4ED8">${Math.round(maxRps)}</text>
  <text x="${oxA + pad.left - 5}" y="${pad.top + ph + 3}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8" fill="#64748B">0</text>
  <text x="${oxA + panelW - pad.right + 5}" y="${pad.top + 4}" text-anchor="start" font-family="Noto Sans Mono, monospace" font-size="8" fill="#475569">${Math.round(maxVus)}</text>
  <polyline fill="none" stroke="#94A3B8" stroke-width="1.4" stroke-dasharray="4 3" points="${vusPoly}"/>
  <polyline fill="none" stroke="#1D4ED8" stroke-width="2" stroke-linejoin="round" points="${rpsPoly}"/>
  <text x="${oxA + 10}" y="29" font-family="Noto Sans, sans-serif" font-size="7.8" fill="#1D4ED8">— req/s (trái)</text>
  <text x="${oxA + 82}" y="29" font-family="Noto Sans, sans-serif" font-size="7.8" fill="#64748B">--- Target VUs (phải)</text>
  ${renderXTicks(oxA)}

  <!-- Panel B -->
  <rect x="${oxB + 0.5}" y="0.5" width="${panelW - 1}" height="${height - 1}" rx="7" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="${oxB + 10}" y="17" font-family="Noto Sans, sans-serif" font-size="9.5" font-weight="700" fill="#1E293B">Độ trễ p95 (ms) &amp; Tỷ lệ lỗi 429 (%)</text>
  <line x1="${oxB + pad.left}" y1="${pad.top}" x2="${oxB + panelW - pad.right}" y2="${pad.top}" stroke="#F1F5F9"/>
  <line x1="${oxB + pad.left}" y1="${pad.top + ph}" x2="${oxB + panelW - pad.right}" y2="${pad.top + ph}" stroke="#94A3B8"/>
  <text x="${oxB + pad.left - 5}" y="${pad.top + 4}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8" fill="#D97706">${Math.round(maxP95)}</text>
  <text x="${oxB + pad.left - 5}" y="${pad.top + ph + 3}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8" fill="#64748B">0</text>
  <text x="${oxB + panelW - pad.right + 5}" y="${pad.top + 4}" text-anchor="start" font-family="Noto Sans Mono, monospace" font-size="8" fill="#DC2626">${maxErr.toFixed(0)}%</text>
  <polyline fill="none" stroke="#D97706" stroke-width="2" stroke-linejoin="round" points="${p95Poly}"/>
  <polyline fill="none" stroke="#DC2626" stroke-width="2" stroke-linejoin="round" points="${errPoly}"/>
  <text x="${oxB + 10}" y="29" font-family="Noto Sans, sans-serif" font-size="7.8" fill="#D97706">— p95 ms (trái)</text>
  <text x="${oxB + 86}" y="29" font-family="Noto Sans, sans-serif" font-size="7.8" fill="#DC2626">— Lỗi % (phải)</text>
  ${renderXTicks(oxB)}
</svg>`.trim();
}

/**
 * Chart 2: Concurrent Authenticated Socket.IO Seat-Map Sessions (Target vs Connected vs Joined vs Failed/Dropped).
 */
export function renderSocketConcurrencyChart(socketTests) {
  const stagedRun = (socketTests || []).find((t) => Array.isArray(t.stages) && t.stages.length > 0);
  if (stagedRun) {
    const stages = stagedRun.stages;
    const width = 700;
    const height = 265;
    const pad = { top: 44, right: 24, bottom: 58, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const metrics = [
      { key: 'target_sockets', label: 'Mục tiêu', color: '#94A3B8' },
      { key: 'peak_connected', label: 'Kết nối đạt đỉnh', color: '#0284C7' },
      { key: 'peak_joined', label: 'Đã vào sơ đồ ghế', color: '#059669' },
      { key: 'stage_unexpected_disconnects', label: 'Ngắt bất thường', color: '#DC2626' },
    ];

    const maxVal = Math.max(...stages.map((s) => Number(s.target_sockets || s.peak_joined || 0)), 100);
    const yMax = Math.ceil((maxVal * 1.12) / 500) * 500 || 2500;
    const yScale = (v) => pad.top + plotH - (v / yMax) * plotH;

    const gridLines = [];
    for (let i = 0; i <= 4; i++) {
      const val = (yMax / 4) * i;
      const y = yScale(val);
      gridLines.push(`
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="9.2" fill="#64748B">${Math.round(val).toLocaleString('vi-VN')}</text>
      `);
    }

    const groupW = plotW / stages.length;
    const barW = Math.min(22, (groupW * 0.74) / metrics.length);
    const bars = [];

    stages.forEach((st, gIdx) => {
      const cx = pad.left + gIdx * groupW + groupW / 2;
      const startX = cx - (barW * metrics.length + (metrics.length - 1) * 3) / 2;

      metrics.forEach((m, mIdx) => {
        const val = Number(st[m.key] ?? 0);
        const x = startX + mIdx * (barW + 3);
        const y = yScale(val);
        const h = val > 0 ? Math.max(2, pad.top + plotH - y) : 0;
        if (h > 0) {
          bars.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${m.color}"/>`);
        }
        if (m.key === 'peak_joined') {
          bars.push(
            `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.6" font-weight="700" fill="#065F46">${val.toLocaleString('vi-VN')}</text>`,
          );
        }
      });

      const stageTitle = `${st.stage_name} (${st.hold_sec}s)`;
      const connLabel = `conn p95: ${Math.round(st.connect_p95_ms)}ms`;
      const joinLabel = `join p95: ${Math.round(st.join_p95_ms)}ms`;
      bars.push(`
        <text x="${cx.toFixed(1)}" y="${pad.top + plotH + 16}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="9.5" font-weight="700" fill="#1E293B">${escapeXml(stageTitle)}</text>
        <text x="${cx.toFixed(1)}" y="${pad.top + plotH + 29}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="7.6" fill="#475569">${escapeXml(connLabel)}</text>
        <text x="${cx.toFixed(1)}" y="${pad.top + plotH + 40}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="7.6" fill="#0F766E">${escapeXml(joinLabel)}</text>
      `);
    });

    const legend = metrics
      .map((m, idx) => {
        const lx = pad.left + idx * 148;
        return `
          <rect x="${lx}" y="14" width="10" height="10" rx="2" fill="${m.color}"/>
          <text x="${lx + 15}" y="22.5" font-family="Noto Sans, sans-serif" font-size="9.3" fill="#334155">${escapeXml(m.label)}</text>
        `;
      })
      .join('');

    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ bậc tải Socket.IO sơ đồ ghế từ 100 đến 2.000 phiên">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  ${legend}
  <text x="15" y="${pad.top + plotH / 2}" text-anchor="middle" transform="rotate(-90 15 ${pad.top + plotH / 2})" font-family="Noto Sans, sans-serif" font-size="9.2" fill="#475569">Số phiên Socket.IO</text>
  ${gridLines.join('')}
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#94A3B8" stroke-width="1.1"/>
  ${bars.join('')}
</svg>`.trim();
  }

  const validTests = (socketTests || []).filter(
    (t) => t.targetSessions !== null || t.connectedPeak !== null || t.joinedSeatMap !== null,
  );

  if (validTests.length === 0) {
    return renderEmptyChartBox({
      title: 'Biểu đồ 2 — Phiên Socket.IO sơ đồ ghế đồng thời (dùng chung 1 tài khoản demo)',
      subtitle: 'Biểu đồ sẽ đối chiếu số phiên mục tiêu, kết nối thành công, đã vào sơ đồ ghế và lỗi/ngắt kết nối từ dữ liệu thực.',
      expectedPath: 'docs/evidence/load-2000/sockets/*.json',
    });
  }

  const width = 700;
  const height = 260;
  const pad = { top: 44, right: 24, bottom: 54, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const metrics = [
    { key: 'targetSessions', label: 'Mục tiêu', color: '#94A3B8' },
    { key: 'connectedPeak', label: 'Kết nối đạt đỉnh', color: '#0284C7' },
    { key: 'joinedSeatMap', label: 'Vào sơ đồ ghế', color: '#059669' },
    { key: 'failedConnect', label: 'Lỗi kết nối', color: '#DC2626' },
  ];

  let maxVal = 10;
  for (const t of validTests) {
    for (const m of metrics) {
      if (t[m.key] !== null && t[m.key] > maxVal) maxVal = t[m.key];
    }
  }
  const yMax = Math.ceil((maxVal * 1.15) / 50) * 50 || 100;
  const yScale = (v) => pad.top + plotH - (v / yMax) * plotH;

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const val = (yMax / 4) * i;
    const y = yScale(val);
    gridLines.push(`
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>
      <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="9.5" fill="#64748B">${Math.round(val)}</text>
    `);
  }

  const groupW = plotW / validTests.length;
  const barW = Math.min(34, (groupW * 0.72) / metrics.length);
  const bars = [];

  validTests.forEach((t, gIdx) => {
    const cx = pad.left + gIdx * groupW + groupW / 2;
    const startX = cx - (barW * metrics.length + (metrics.length - 1) * 5) / 2;

    metrics.forEach((m, mIdx) => {
      const val = t[m.key];
      if (val === null || val === undefined) return;
      const x = startX + mIdx * (barW + 5);
      const y = yScale(val);
      const h = Math.max(1, pad.top + plotH - y);
      bars.push(`
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${m.color}"/>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.8" fill="#1E293B">${Math.round(val)}</text>
      `);
    });

    const shortName = t.name.length > 28 ? `${t.name.slice(0, 26)}…` : t.name;
    const subLabel =
      t.connectLatencyMs?.p95 !== null && t.connectLatencyMs?.p95 !== undefined
        ? `connect p95: ${fmtNum(t.connectLatencyMs.p95, 0)} ms`
        : '';
    bars.push(`
      <text x="${cx.toFixed(1)}" y="${pad.top + plotH + 17}" text-anchor="middle" font-family="Noto Sans, sans-serif" font-size="10" font-weight="600" fill="#1E293B">${escapeXml(shortName)}</text>
      ${subLabel ? `<text x="${cx.toFixed(1)}" y="${pad.top + plotH + 31}" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.8" fill="#64748B">${escapeXml(subLabel)}</text>` : ''}
    `);
  });

  const legend = metrics
    .map((m, idx) => {
      const lx = pad.left + idx * 145;
      return `
        <rect x="${lx}" y="14" width="10" height="10" rx="2" fill="${m.color}"/>
        <text x="${lx + 15}" y="22.5" font-family="Noto Sans, sans-serif" font-size="9.5" fill="#334155">${escapeXml(m.label)}</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ phiên Socket.IO sơ đồ ghế đồng thời">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  ${legend}
  <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" transform="rotate(-90 16 ${pad.top + plotH / 2})" font-family="Noto Sans, sans-serif" font-size="9.5" fill="#475569">Số phiên</text>
  ${gridLines.join('')}
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#94A3B8" stroke-width="1.1"/>
  ${bars.join('')}
</svg>`.trim();
}

/**
 * Chart 3: AWS CloudWatch Resource Utilization Peak (%) from cloud/window-*.md (0-100% scale).
 */
export function renderAwsResourceChart(cloudWindowSummary) {
  const metrics = cloudWindowSummary?.metrics || [];
  const wanted = [
    { match: 'ECS api CPU Max (%)', label: 'ECS api — CPU Max', color: '#1D4ED8' },
    { match: 'ECS api Mem Max (%)', label: 'ECS api — Mem Max', color: '#0284C7' },
    { match: 'ECS web CPU Max (%)', label: 'ECS web — CPU Max', color: '#2563EB' },
    { match: 'ECS web Mem Max (%)', label: 'ECS web — Mem Max', color: '#0EA5E9' },
    { match: 'ECS worker CPU Max (%)', label: 'ECS worker — CPU Max', color: '#64748B' },
    { match: 'ECS worker Mem Max (%)', label: 'ECS worker — Mem Max', color: '#94A3B8' },
    { match: 'RDS CPUUtilization Max (%)', label: 'RDS PostgreSQL — CPU Max', color: '#D97706' },
    { match: 'Valkey tixflow72-001 CPU Max (%)', label: 'Valkey Primary — CPU Max', color: '#0F766E' },
    { match: 'Valkey tixflow72-001 MemUsage Max (%)', label: 'Valkey Primary — Mem Max', color: '#14B8A6' },
  ];

  const rows = [];
  for (const w of wanted) {
    const found = metrics.find((m) => m.name === w.match);
    if (found && found.max !== null) {
      rows.push({ label: w.label, value: found.max, avg: found.avg, color: w.color });
    }
  }

  if (rows.length === 0) {
    return renderEmptyChartBox({
      title: 'Biểu đồ 3 — Mức sử dụng tài nguyên AWS CloudWatch (%)',
      subtitle: 'Chưa có bảng chỉ số phần trăm từ tệp cloud/window-*.md.',
      expectedPath: 'docs/evidence/load-2000/cloud/window-*.md',
    });
  }

  const width = 700;
  const rowH = 24;
  const height = 42 + rows.length * rowH + 14;
  const labelW = 195;
  const barMaxW = width - labelW - 125;

  const gridTicks = [0, 25, 50, 75, 100];
  const gridSvg = gridTicks
    .map((pct) => {
      const x = labelW + (pct / 100) * barMaxW;
      return `
        <line x1="${x.toFixed(1)}" y1="28" x2="${x.toFixed(1)}" y2="${height - 14}" stroke="#E2E8F0" stroke-width="1"/>
        <text x="${x.toFixed(1)}" y="22" text-anchor="middle" font-family="Noto Sans Mono, monospace" font-size="8.2" fill="#64748B">${pct}%</text>
      `;
    })
    .join('');

  const barsSvg = rows
    .map((r, i) => {
      const y = 34 + i * rowH;
      const bw = Math.max(2, (Math.min(100, r.value) / 100) * barMaxW);
      const avgStr = r.avg !== null ? ` (avg ${r.avg.toFixed(1)}%)` : '';
      return `
        <text x="${labelW - 10}" y="${y + 12}" text-anchor="end" font-family="Noto Sans, sans-serif" font-size="9" fill="#1E293B">${escapeXml(r.label)}</text>
        <rect x="${labelW}" y="${y + 2}" width="${bw.toFixed(1)}" height="13" rx="2.5" fill="${r.color}"/>
        <text x="${(labelW + bw + 6).toFixed(1)}" y="${y + 12}" font-family="Noto Sans Mono, monospace" font-size="8.4" fill="#334155">${r.value.toFixed(1)}%${escapeXml(avgStr)}</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Biểu đồ mức sử dụng tài nguyên AWS CloudWatch">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="12" y="20" font-family="Noto Sans, sans-serif" font-size="9.5" font-weight="700" fill="#1E293B">Đỉnh sử dụng tài nguyên (0–100%)</text>
  ${gridSvg}
  ${barsSvg}
</svg>`.trim();
}

/**
 * Chart 3 Fallback: Infrastructure Monitoring Chart (CloudWatch / Prometheus / Monitor metrics).
 * Draws time-series line plots if points >= 2, otherwise summary horizontal bars.
 */
export function renderMonitorChart(monitorSeries) {
  if (!monitorSeries || monitorSeries.length === 0) {
    return renderEmptyChartBox({
      title: 'Biểu đồ 3 — Giám sát tài nguyên hạ tầng AWS (ECS / ALB / RDS / Valkey)',
      subtitle: 'Biểu đồ chuỗi thời gian hoặc tổng hợp CPU, RAM, kết nối và lỗi hệ thống sẽ được vẽ từ dữ liệu giám sát thực.',
      expectedPath: 'docs/evidence/load-2000/monitor/*.{json,csv}',
    });
  }

  const withPoints = monitorSeries.filter((s) => Array.isArray(s.points) && s.points.length >= 2);
  const width = 700;

  if (withPoints.length > 0) {
    // Render up to 4 sparkline-style detailed panels in a 2-column grid
    const panels = withPoints.slice(0, 4);
    const cols = panels.length === 1 ? 1 : 2;
    const rows = Math.ceil(panels.length / cols);
    const panelW = cols === 1 ? width : (width - 16) / 2;
    const panelH = 148;
    const totalH = rows * panelH + (rows - 1) * 12;
    const palette = ['#1D4ED8', '#0F766E', '#B45309', '#7C3AED'];

    const renderedPanels = panels.map((s, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ox = col * (panelW + 16);
      const oy = row * (panelH + 12);
      const p = { top: 34, right: 14, bottom: 26, left: 42 };
      const pw = panelW - p.left - p.right;
      const ph = panelH - p.top - p.bottom;
      const vals = s.points.map((pt) => pt.value);
      const minV = Math.min(0, ...vals);
      const maxV = Math.max(...vals, minV + 1);
      const color = palette[idx % palette.length];

      const coords = s.points.map((pt, i) => {
        const x = ox + p.left + (i / (s.points.length - 1)) * pw;
        const y = oy + p.top + ph - ((pt.value - minV) / (maxV - minV)) * ph;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });

      const title = s.label.length > 36 ? `${s.label.slice(0, 34)}…` : s.label;
      const unitStr = s.unit ? ` ${s.unit}` : '';
      const firstTs = (s.points[0]?.ts || '').slice(11, 19);
      const lastTs = (s.points[s.points.length - 1]?.ts || '').slice(11, 19);

      return `
        <rect x="${ox + 0.5}" y="${oy + 0.5}" width="${panelW - 1}" height="${panelH - 1}" rx="7" fill="#FFFFFF" stroke="#E2E8F0"/>
        <text x="${ox + 12}" y="${oy + 18}" font-family="Noto Sans, sans-serif" font-size="10" font-weight="700" fill="#1E293B">${escapeXml(title)}</text>
        <text x="${ox + panelW - 12}" y="${oy + 18}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8.8" fill="#475569">avg ${fmtNum(s.avg)}${escapeXml(unitStr)} · max ${fmtNum(s.max)}${escapeXml(unitStr)}</text>
        <line x1="${ox + p.left}" y1="${oy + p.top}" x2="${ox + panelW - p.right}" y2="${oy + p.top}" stroke="#F1F5F9"/>
        <line x1="${ox + p.left}" y1="${oy + p.top + ph}" x2="${ox + panelW - p.right}" y2="${oy + p.top + ph}" stroke="#CBD5E1"/>
        <text x="${ox + p.left - 5}" y="${oy + p.top + 4}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8.2" fill="#64748B">${fmtNum(maxV, 0)}</text>
        <text x="${ox + p.left - 5}" y="${oy + p.top + ph + 3}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8.2" fill="#64748B">${fmtNum(minV, 0)}</text>
        <polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${coords.join(' ')}"/>
        <text x="${ox + p.left}" y="${oy + panelH - 8}" font-family="Noto Sans Mono, monospace" font-size="8" fill="#64748B">${escapeXml(firstTs)}</text>
        <text x="${ox + panelW - p.right}" y="${oy + panelH - 8}" text-anchor="end" font-family="Noto Sans Mono, monospace" font-size="8" fill="#64748B">${escapeXml(lastTs)}</text>
      `;
    });

    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${totalH}" width="100%" role="img" aria-label="Biểu đồ giám sát hạ tầng AWS">
  ${renderedPanels.join('')}
</svg>`.trim();
  }

  // Fallback: horizontal bar summary of peak values
  const top = monitorSeries.slice(0, 8);
  const rowH = 28;
  const height = 34 + top.length * rowH + 14;
  const labelW = 240;
  const barMaxW = width - labelW - 95;
  const maxVal = Math.max(...top.map((s) => s.max || s.avg || 0), 1);

  const rows = top
    .map((s, i) => {
      const y = 30 + i * rowH;
      const val = s.max ?? s.avg ?? 0;
      const bw = Math.max(2, (val / maxVal) * barMaxW);
      const label = s.label.length > 34 ? `${s.label.slice(0, 32)}…` : s.label;
      return `
        <text x="${labelW - 10}" y="${y + 13}" text-anchor="end" font-family="Noto Sans, sans-serif" font-size="9.5" fill="#1E293B">${escapeXml(label)}</text>
        <rect x="${labelW}" y="${y + 3}" width="${bw.toFixed(1)}" height="14" rx="3" fill="#0F766E"/>
        <text x="${(labelW + bw + 6).toFixed(1)}" y="${y + 13.5}" font-family="Noto Sans Mono, monospace" font-size="9" fill="#334155">${fmtNum(val, 1)}${escapeXml(s.unit ? ` ${s.unit}` : '')}</text>
      `;
    })
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Tổng hợp chỉ số giám sát hạ tầng">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>
  <text x="14" y="19" font-family="Noto Sans, sans-serif" font-size="10.5" font-weight="700" fill="#1E293B">Giá trị đỉnh ghi nhận trong cửa sổ kiểm thử</text>
  ${rows}
</svg>`.trim();
}
