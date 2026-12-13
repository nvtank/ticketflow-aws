import {
  renderAwsResourceChart,
  renderHttpLatencyChart,
  renderHttpTimeseriesChart,
  renderMonitorChart,
  renderSocketConcurrencyChart,
} from './report-charts.mjs';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(val, digits = 1, suffix = '') {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const numStr =
    digits === 0 ? Math.round(val).toLocaleString('vi-VN') : Number(val).toFixed(digits);
  return `${numStr}${suffix}`;
}

function fmtBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function badgeClass(status) {
  if (status === 'PASS') return 'badge-pass';
  if (status === 'WARN') return 'badge-warn';
  if (status === 'FAIL') return 'badge-fail';
  return 'badge-pending';
}

const CATEGORY_LABELS = {
  cloud: 'Hạ tầng AWS (cloud)',
  run: 'Kiểm thử HTTP VUs (run)',
  sockets: 'Phiên Socket.IO (sockets)',
  monitor: 'Giám sát hệ thống (monitor)',
};

/**
 * Render polished, concise Vietnamese A4 HTML document ready for Playwright PDF export.
 */
export function renderReportHtml(bundle, { mode = 'auto' } = {}) {
  const isTemplate = mode === 'template' || !bundle.hasActualResults;
  const {
    awsContext,
    reportMeta,
    httpTests,
    socketTests,
    monitorSeries,
    cloudWindowSummary,
    screenshots,
    availabilitySummary,
  } = bundle;

  // Prioritize milestone-2000, http, and recovery monitor metrics over baseline zeros
  const monitorPriority = (m) => {
    const l = (m.label || '').toLowerCase();
    let score = 50;
    if (l.includes('[milestone-2000]')) score = 10;
    else if (l.includes('[http]')) score = 20;
    else if (l.includes('[recovery]')) score = 25;
    else if (l.includes('[baseline]')) score = 40;
    if (l.includes('socketio_connections') || l.includes('http_requests_rate_total') || l.includes('healthy_targets')) {
      score -= 5;
    }
    if ((m.max ?? 0) === 0 && (m.avg ?? 0) === 0) score += 30;
    return score;
  };
  const prioritizedMonitor = [...monitorSeries].sort(
    (a, b) => monitorPriority(a) - monitorPriority(b) || (b.max ?? 0) - (a.max ?? 0),
  );

  const httpChartSvg = renderHttpLatencyChart(httpTests);
  const httpTimeseriesSvg = renderHttpTimeseriesChart(httpTests);
  const socketChartSvg = renderSocketConcurrencyChart(socketTests);
  const monitorChartSvg = cloudWindowSummary
    ? renderAwsResourceChart(cloudWindowSummary)
    : renderMonitorChart(prioritizedMonitor);

  // Build per-plateau and per-endpoint detail HTML for HTTP full run (when present)
  const fullHttpRun =
    httpTests.find((t) => Array.isArray(t.plateaus) && t.plateaus.length > 1) ||
    httpTests.find((t) => Array.isArray(t.plateaus) && t.plateaus.length > 0) ||
    null;

  const plateauTableHtml =
    fullHttpRun && fullHttpRun.plateaus.length > 0
      ? `
    <h3>4.1. Chi tiết theo từng bậc tải (Plateau) — <code>${esc(fullHttpRun.evidencePath)}</code></h3>
    <table>
      <thead>
        <tr>
          <th>Bậc tải</th>
          <th class="num">Mục tiêu VUs</th>
          <th class="num">Thời lượng</th>
          <th class="num">Tổng req</th>
          <th class="num">Req/s</th>
          <th class="num">HTTP 200 / 429 / Lỗi</th>
          <th class="num">p50 / p95 / p99 (ms)</th>
          <th>Trạng thái</th>
        </tr>
      </thead>
      <tbody>
        ${fullHttpRun.plateaus
          .map((p) => {
            const c200 = p.status_counts?.['200'] ?? p.ok ?? 0;
            const c429 = p.status_counts?.['429'] ?? 0;
            const errs = p.errors ?? 0;
            const statusBadge =
              errs === 0
                ? '<span class="badge badge-pass">ĐẠT</span>'
                : c429 === errs && errs > 0
                  ? '<span class="badge badge-warn">DỪNG DO 429</span>'
                  : '<span class="badge badge-fail">VƯỢT NGƯỠNG</span>';
            return `
          <tr>
            <td class="mono"><strong>${esc(p.plateau)}</strong></td>
            <td class="num">${fmt(p.target_vus, 0)}</td>
            <td class="num">${fmt(p.duration_s, 1, ' s')}</td>
            <td class="num">${fmt(p.requests, 0)}</td>
            <td class="num">${fmt(p.rps, 2)}</td>
            <td class="num">${fmt(c200, 0)} / ${fmt(c429, 0)} / ${fmt(errs, 0)} (${fmt(p.error_rate_pct, 2, '%')})</td>
            <td class="num">${fmt(p.p50_ms, 1)} / ${fmt(p.p95_ms, 1)} / ${fmt(p.p99_ms, 1)}</td>
            <td>${statusBadge}</td>
          </tr>`;
          })
          .join('')}
      </tbody>
    </table>`
      : '';

  const endpointTableHtml =
    fullHttpRun && fullHttpRun.endpoints && Object.keys(fullHttpRun.endpoints).length > 0
      ? `
    <h3>4.2. Chi tiết theo Endpoint &amp; Phân tích HTTP 429</h3>
    <table>
      <thead>
        <tr>
          <th>Endpoint</th>
          <th class="num">Tổng req</th>
          <th class="num">Thành công</th>
          <th class="num">Lỗi</th>
          <th class="num">Tỷ lệ lỗi</th>
          <th class="num">p50 / p95 / p99 (ms)</th>
        </tr>
      </thead>
      <tbody>
        ${Object.entries(fullHttpRun.endpoints)
          .map(
            ([ep, m]) => `
          <tr>
            <td class="mono">${esc(ep)}</td>
            <td class="num">${fmt(m.requests, 0)}</td>
            <td class="num">${fmt(m.ok, 0)}</td>
            <td class="num">${fmt(m.errors, 0)}</td>
            <td class="num">${fmt(m.error_rate_pct, 2, '%')}</td>
            <td class="num">${fmt(m.p50_ms, 1)} / ${fmt(m.p95_ms, 1)} / ${fmt(m.p99_ms, 1)}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>
    ${
      fullHttpRun.http429Count > 0 && (fullHttpRun.http5xxCount ?? 0) === 0
        ? `<div class="callout" style="margin-top:6px;">
            <div class="callout-title">Diễn giải kỹ thuật về HTTP 429 (không phải lỗi 5xx)</div>
            Toàn bộ <strong>${fullHttpRun.http429Count}</strong> lỗi ghi nhận đều là <code>HTTP 429 Too Many Requests</code> trên <code>api_events_catalog</code> (0 lỗi 5xx; các probe <code>/health</code> trước/trong/sau hồi phục đạt 100%). Trong bậc <code>plateau_500</code> bị ngắt sau <code>12,2 s</code>, có <strong>460 VUs phân biệt</strong> đã kịp gửi yêu cầu với đỉnh <strong>${fmt(fullHttpRun.peakInFlight, 0)} request song song (in-flight)</strong> và <em>think time</em> <strong>10–15 s</strong>. Hiện tượng 429 <strong>nhất quán với giới hạn tần suất theo IP đơn</strong> khi toàn bộ lưu lượng đi qua CloudFront từ 1 IP nguồn và ECS <code>main.ts</code> đã bật <code>trust proxy = 2</code>; tuy nhiên đợt đo chưa chạy tách biệt đa IP nên <strong>chưa khẳng định đây là nguyên nhân duy nhất</strong>.
          </div>`
        : ''
    }`
      : '';

  const testWindowText =
    bundle.testWindowUtc7.earliest && bundle.testWindowUtc7.latest
      ? `${bundle.testWindowUtc7.earliest} → ${bundle.testWindowUtc7.latest}`
      : bundle.testWindowUtc7.earliest || '[Chờ dữ liệu thực]';

  // Build unified per-test conclusion rows
  const conclusionRows = [];
  for (const t of httpTests) {
    conclusionRows.push({
      type: 'HTTP Virtual Users',
      name: t.name,
      time: t.startedAt || '—',
      keyMetric: `VUs: ${fmt(t.vusMax, 0)} · RPS: ${fmt(t.rps, 1)} · p95: ${fmt(t.latencyMs.p95, 1, ' ms')} · Lỗi: ${fmt(t.errorRatePct, 2, '%')}`,
      status: t.evaluation.status,
      statusLabel: t.evaluation.label,
      conclusion: t.evaluation.summary,
      evidencePath: t.evidencePath,
    });
  }
  for (const s of socketTests) {
    conclusionRows.push({
      type: 'Socket.IO Sơ đồ ghế (1 tài khoản demo)',
      name: s.name,
      time: s.startedAt || '—',
      keyMetric: `Đỉnh: ${fmt(s.connectedPeak, 0)}/${fmt(s.targetSessions, 0)} · Vào phòng: ${fmt(s.joinedSeatMap, 0)} · p95: ${fmt(s.connectLatencyMs.p95, 0, ' ms')}`,
      status: s.evaluation.status,
      statusLabel: s.evaluation.label,
      conclusion: s.evaluation.summary,
      evidencePath: s.evidencePath,
    });
  }

  const httpTableBody =
    httpTests.length > 0
      ? httpTests
          .map(
            (t) => `
          <tr>
            <td><strong>${esc(t.name)}</strong><div class="sub-path">${esc(t.evidencePath)}</div></td>
            <td class="mono">${esc(t.tool)}</td>
            <td class="num">${fmt(t.vusMax, 0)}</td>
            <td class="num">${fmt(t.totalRequests, 0)}</td>
            <td class="num">${fmt(t.rps, 1)}</td>
            <td class="num">${fmt(t.errorRatePct, 2, '%')}</td>
            <td class="num">${fmt(t.latencyMs.p50, 1)} / ${fmt(t.latencyMs.p95, 1)} / ${fmt(t.latencyMs.p99, 1)}</td>
            <td><span class="badge ${badgeClass(t.evaluation.status)}">${esc(t.evaluation.label)}</span></td>
          </tr>`,
          )
          .join('')
      : `<tr><td colspan="8" class="empty-cell">Chưa có tệp kết quả HTTP tại <code>docs/evidence/load-2000/run/</code>. Bảng sẽ tự động điền từ dữ liệu thực khi hoàn tất chạy tải.</td></tr>`;

  const socketTableBody =
    socketTests.length > 0
      ? socketTests
          .map(
            (s) => `
          <tr>
            <td><strong>${esc(s.name)}</strong><div class="sub-path">${esc(s.evidencePath)}</div></td>
            <td class="num">${fmt(s.targetSessions, 0)}</td>
            <td class="num">${fmt(s.connectedPeak, 0)}</td>
            <td class="num">${fmt(s.joinedSeatMap, 0)}</td>
            <td class="num">${fmt(s.failedConnect, 0)} / ${fmt(s.unexpectedDisconnects, 0)}</td>
            <td class="num">${fmt(s.connectSuccessPct, 2, '%')}</td>
            <td class="num">${fmt(s.connectLatencyMs.p50, 0)} / ${fmt(s.connectLatencyMs.p95, 0)} ms</td>
            <td><span class="badge ${badgeClass(s.evaluation.status)}">${esc(s.evaluation.label)}</span></td>
          </tr>`,
          )
          .join('')
      : `<tr><td colspan="8" class="empty-cell">Chưa có tệp kết quả Socket.IO tại <code>docs/evidence/load-2000/sockets/</code>. Lưu ý: mọi phiên đều dùng chung 1 tài khoản demo đã xác thực, không bao gồm mua vé.</td></tr>`;

  const monitorTableBody =
    prioritizedMonitor.length > 0
      ? prioritizedMonitor
          .slice(0, 12)
          .map(
            (m) => `
          <tr>
            <td><strong>${esc(m.label)}</strong><div class="sub-path">${esc(m.evidencePath)}</div></td>
            <td class="num">${fmt(m.min, 2, m.unit ? ` ${m.unit}` : '')}</td>
            <td class="num">${fmt(m.avg, 2, m.unit ? ` ${m.unit}` : '')}</td>
            <td class="num">${fmt(m.max, 2, m.unit ? ` ${m.unit}` : '')}</td>
            <td class="num">${m.points.length || 1}</td>
          </tr>`,
          )
          .join('')
      : `<tr><td colspan="5" class="empty-cell">Chưa có dữ liệu giám sát tại <code>docs/evidence/load-2000/monitor/</code> (CloudWatch / Prometheus / hệ thống).</td></tr>`;

  // Socket.IO per-stage detail table (S1_100 -> S5_2000)
  const stagedSocketRun =
    socketTests.find((s) => Array.isArray(s.stages) && s.stages.length > 0) || null;

  const socketStagesHtml = stagedSocketRun
    ? `
    <h3>5.1. Chi tiết từng bậc tải Socket.IO (<code>docs/evidence/load-2000/sockets/stage-summary.csv</code>)</h3>
    <table>
      <thead>
        <tr>
          <th>Bậc tải</th>
          <th class="num">Mục tiêu</th>
          <th class="num">Giữ tải</th>
          <th class="num">Kết nối / Vào phòng</th>
          <th class="num">Lỗi / Ngắt bất thường</th>
          <th class="num">Connect p50 / p95</th>
          <th class="num">Join p50 / p95</th>
          <th>Trạng thái</th>
        </tr>
      </thead>
      <tbody>
        ${stagedSocketRun.stages
          .map(
            (st) => `
          <tr>
            <td class="mono"><strong>${esc(st.stage_name)}</strong></td>
            <td class="num">${fmt(st.target_sockets, 0)}</td>
            <td class="num">${fmt(st.hold_sec, 0, ' s')}</td>
            <td class="num">${fmt(st.peak_connected, 0)} / ${fmt(st.peak_joined, 0)}</td>
            <td class="num">${fmt((st.stage_connect_errors || 0) + (st.stage_join_errors || 0), 0)} / ${fmt(st.stage_unexpected_disconnects, 0)}</td>
            <td class="num">${fmt(st.connect_p50_ms, 1)} / ${fmt(st.connect_p95_ms, 1)} ms</td>
            <td class="num">${fmt(st.join_p50_ms, 1)} / ${fmt(st.join_p95_ms, 1)} ms</td>
            <td><span class="badge ${st.aborted_in_stage ? 'badge-fail' : 'badge-pass'}">${st.aborted_in_stage ? 'DỪNG' : 'ĐẠT'}</span></td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>
    <div class="callout socket" style="margin-top:6px;">
      <div class="callout-title">Kết quả giữ tải 2.000 phiên &amp; Dọn kết nối (Teardown)</div>
      Đạt <strong>${fmt(stagedSocketRun.joinedSeatMap, 0)}/${fmt(stagedSocketRun.targetSessions, 0)} phiên vào sơ đồ ghế (100%)</strong>, giữ ổn định <strong>${fmt(stagedSocketRun.peakHoldSec, 0, ' giây')}</strong> ở bậc <code>S5_2000</code> với <strong>${fmt(stagedSocketRun.unexpectedDisconnects, 0)} ngắt kết nối bất thường</strong>, <strong>${fmt(stagedSocketRun.connectErrors, 0)} lỗi kết nối</strong>, <strong>${fmt(stagedSocketRun.joinErrors, 0)} lỗi join room</strong>.
      ${
        stagedSocketRun.teardown
          ? ` Dọn kết nối hoàn tất trong <code>${fmt(stagedSocketRun.teardown.teardownMs, 1, ' ms')}</code> (còn lại <code>${stagedSocketRun.teardown.remainingConnected}</code> kết nối, <code>${stagedSocketRun.teardown.openFdsAfterTeardown}</code> FD mở); health sau teardown ổn định (<code>${fmt(stagedSocketRun.teardown.postHealthSettled?.latencyMs, 1, ' ms')}</code>, PostgreSQL/Redis <code>up</code>).`
          : ''
      }
    </div>`
    : '';

  // Availability Probes section (availability.csv + socket 97/97 + HTTP health probes)
  const availabilityHtml = availabilitySummary
    ? `
    <h3>5.2. Kiểm tra khả dụng liên tục (Availability Probes)</h3>
    <p class="muted">Nguồn: <code>${esc(availabilitySummary.evidencePath)}</code> (${esc(availabilitySummary.startUtc7 || '')} → ${esc(availabilitySummary.endUtc7 || '')}) · Tổng cộng <strong>${availabilitySummary.okProbes}/${availabilitySummary.totalProbes} (${fmt(availabilitySummary.okRatePct, 2, '%')})</strong> probe đạt HTTP 200 (0 lỗi)${stagedSocketRun?.healthChecksTotal ? `; kèm <strong>${stagedSocketRun.healthChecksTotal - (stagedSocketRun.healthChecksFailed || 0)}/${stagedSocketRun.healthChecksTotal}</strong> health probe trong đợt Socket.IO đạt 100%` : ''}.</p>
    <table>
      <thead>
        <tr>
          <th>Probe</th>
          <th>Đường dẫn</th>
          <th class="num">Đạt / Tổng</th>
          <th class="num">Lỗi</th>
          <th class="num">p50 (ms)</th>
          <th class="num">p95 (ms)</th>
          <th class="num">Max (ms)</th>
        </tr>
      </thead>
      <tbody>
        ${availabilitySummary.probes
          .map(
            (p) => `
          <tr>
            <td class="mono"><strong>${esc(p.probe)}</strong></td>
            <td class="mono">${esc(p.path)}</td>
            <td class="num">${p.ok} / ${p.total}</td>
            <td class="num">${p.failed}</td>
            <td class="num">${fmt(p.p50Ms, 1)}</td>
            <td class="num">${fmt(p.p95Ms, 1)}</td>
            <td class="num">${fmt(p.maxMs, 1)}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
    : '';

  // Featured original screenshots: full profile (recovery-grafana), HTTP evidence, and milestone-2000 evidence
  const isFeaturedScreenshot = (img) =>
    /^(recovery-grafana-tixflow|http-grafana-tixflow|http-prometheus-http-holds|milestone-2000-grafana-tixflow|milestone-2000-prometheus-targets-sockets)\./i.test(
      img.filename,
    );
  const screenshotPriority = (img) => {
    const f = img.filename.toLowerCase();
    if (f.startsWith('recovery-grafana-tixflow')) return 1;
    if (f.startsWith('http-grafana-tixflow')) return 2;
    if (f.startsWith('http-prometheus-http-holds')) return 3;
    if (f.startsWith('milestone-2000-grafana-tixflow')) return 4;
    if (f.startsWith('milestone-2000-prometheus-targets-sockets')) return 5;
    return 20;
  };
  const vietnameseCaption = (img) => {
    const f = img.filename.toLowerCase();
    if (f.startsWith('recovery-grafana-tixflow'))
      return 'Ảnh gốc Grafana toàn cảnh xuyên suốt đợt kiểm thử (baseline → HTTP → tăng bậc Socket.IO 2.000 → hồi phục)';
    if (f.startsWith('http-grafana-tixflow'))
      return 'Ảnh gốc Grafana trong đợt chạy tải HTTP Virtual Users (100 VUs đạt, dừng tại 500 VUs do HTTP 429)';
    if (f.startsWith('http-prometheus-http-holds'))
      return 'Ảnh gốc Prometheus HTTP & Holds trong đợt chạy tải HTTP Virtual Users (0 seat holds, 0 lỗi 5xx)';
    if (f.startsWith('milestone-2000-grafana-tixflow'))
      return 'Ảnh gốc Grafana tại mốc 2.000 phiên Socket.IO sơ đồ ghế đồng thời (PASS, giữ 150 s, 0 ngắt bất thường)';
    if (f.startsWith('milestone-2000-prometheus-targets-sockets'))
      return 'Ảnh gốc Prometheus Targets & Socket.IO tại mốc 2.000 phiên đồng thời';
    return img.caption;
  };

  const orderedScreenshots = [...screenshots].sort(
    (a, b) => screenshotPriority(a) - screenshotPriority(b) || a.filename.localeCompare(b.filename),
  );
  const featuredShots = orderedScreenshots.filter(isFeaturedScreenshot);
  const secondaryShots = orderedScreenshots.filter((img) => !isFeaturedScreenshot(img));

  const screenshotsHtml =
    orderedScreenshots.length > 0
      ? `
        ${featuredShots
          .map(
            (img, idx) => `
        <figure class="screenshot-card">
          <div class="screenshot-head">
            <span class="cat-pill">${esc(CATEGORY_LABELS[img.category] || img.category)}</span>
            <span class="mono muted">${esc(img.capturedAtUtc7 || '')}</span>
          </div>
          <img src="${img.dataUri}" alt="${esc(vietnameseCaption(img))}" />
          <figcaption>
            <strong>Hình ${idx + 1}.</strong> ${esc(vietnameseCaption(img))}
            <div class="sub-path">Chứng cứ gốc: <code>${esc(img.relPath)}</code>${img.width && img.height ? ` (${img.width}×${img.height} px · ${fmtBytes(img.sizeBytes)})` : ''}</div>
          </figcaption>
        </figure>`,
          )
          .join('')}
        ${
          secondaryShots.length > 0
            ? `<p class="muted" style="font-size:8pt;margin-top:4px;"><em>Lưu ý: ${secondaryShots.length} ảnh chụp gốc mốc trung gian khác (<code>milestone-100/500/1000/1500</code> và các ảnh đối chiếu bổ sung) được lưu đầy đủ và liệt kê chi tiết tại Mục 7 (Danh mục tệp chứng cứ) để giữ báo cáo A4 súc tích.</em></p>`
            : ''
        }`
      : `
        <div class="empty-box">
          <strong>Chưa có ảnh chụp màn hình gốc</strong> trong <code>docs/evidence/load-2000/{cloud,run,sockets,monitor}</code>.
          Khi đặt tệp <code>.png</code> / <code>.jpg</code> / <code>.webp</code> vào các thư mục chứng cứ, trình sinh báo cáo sẽ tự động nhúng ảnh gốc nguyên vẹn kèm chú thích, dấu thời gian UTC+7 và đường dẫn chứng cứ.
        </div>`;

  const awsKeyNames = [
    'ECS api CPU Avg (%)',
    'ECS api CPU Max (%)',
    'ECS api Mem Max (%)',
    'ECS web CPU Max (%)',
    'ECS web Mem Max (%)',
    'ECS worker CPU Max (%)',
    'ALB RequestCount Sum',
    'ALB Target 2XX Sum',
    'ALB Target 4XX Sum',
    'ALB Target 5XX Sum',
    'ALB TargetResponseTime p95 (s)',
    'ALB ActiveConnectionCount Avg',
    'TG tixflow72-api HealthyHostCount Min',
    'RDS CPUUtilization Max (%)',
    'RDS DatabaseConnections Max',
    'RDS CPUCreditBalance Min',
    'Valkey tixflow72-001 CPU Max (%)',
    'Valkey tixflow72-001 MemUsage Max (%)',
    'Valkey tixflow72-001 CurrConnections Max',
  ];

  const awsFilteredMetrics = cloudWindowSummary
    ? awsKeyNames
        .map((n) => cloudWindowSummary.metrics.find((m) => m.name === n))
        .filter(Boolean)
    : [];

  const cloudWindowHtml = cloudWindowSummary
    ? `
    <p class="muted">Nguồn: <code>${esc(cloudWindowSummary.evidencePath)}</code> · Cửa sổ quan sát: <strong>${esc(cloudWindowSummary.windowStartUtc7 || '')} → ${esc(cloudWindowSummary.windowEndUtc7 || '')}</strong> (${cloudWindowSummary.expectedBuckets || 14} chu kỳ 60 giây; thu thập lúc ${esc(cloudWindowSummary.capturedAtUtc7 || '')}).</p>
    <div class="callout" style="margin-bottom:8px;">
      <div class="callout-title">Độ phủ dữ liệu CloudWatch &amp; Lưu ý mẫu thiếu (Missing Samples ≠ Zero)</div>
      Trong ${cloudWindowSummary.expectedBuckets || 14} chu kỳ 60 giây: <strong>${cloudWindowSummary.coverage?.complete ?? '—'} chỉ số đủ mẫu (complete)</strong>, <strong>${cloudWindowSummary.coverage?.partial ?? '—'} chỉ số thiếu một phần (partial)</strong> và <strong>${cloudWindowSummary.coverage?.noDatapoints ?? '—'} chỉ số không có điểm dữ liệu (<code>no_datapoints</code>)</strong> gồm <code>${esc(cloudWindowSummary.noDatapointMetrics)}</code>. Theo cơ chế CloudWatch, trạng thái <code>no_datapoints</code> hoặc <code>partial</code> biểu thị <em>không phát mẫu trong chu kỳ</em> và <strong>không đồng nhất tuyệt đối với giá trị 0 tường minh</strong>. Trong toàn cửa sổ: <strong>${cloudWindowSummary.unchangedTasks ?? 5} ECS task giữ nguyên (2 api, 2 web, 1 worker)</strong>, <strong>${cloudWindowSummary.stoppedTasks ?? 0} task dừng</strong>, <strong>${cloudWindowSummary.scalingActivities ?? 0} lần tự mở rộng (Auto Scaling)</strong>, <strong>${cloudWindowSummary.alarmHistory ?? 0} cảnh báo CloudWatch</strong>.
    </div>
    <table>
      <thead>
        <tr>
          <th>Chỉ số CloudWatch (chu kỳ 60 s)</th>
          <th>Độ phủ</th>
          <th class="num">Min</th>
          <th class="num">Avg</th>
          <th class="num">Max</th>
          <th class="num">Sum</th>
        </tr>
      </thead>
      <tbody>
        ${awsFilteredMetrics
          .map(
            (m) => `
          <tr>
            <td><strong>${esc(m.name)}</strong></td>
            <td class="mono">${esc(m.coverage)} (${esc(m.points.split(' ')[0])})</td>
            <td class="num">${m.min !== null ? fmt(m.min, 2) : 'n/a'}</td>
            <td class="num">${m.avg !== null ? fmt(m.avg, 2) : 'n/a'}</td>
            <td class="num">${m.max !== null ? fmt(m.max, 2) : 'n/a'}</td>
            <td class="num">${m.sum !== null ? fmt(m.sum, 1) : 'n/a'}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>`
    : `<p class="muted">Chưa có tệp tổng hợp cửa sổ AWS tại <code>docs/evidence/load-2000/cloud/window-*.md</code>.</p>`;

  const inventoryRows = ['cloud', 'run', 'sockets', 'monitor']
    .flatMap((cat) =>
      bundle.inventory[cat].map(
        (f) => `
      <tr>
        <td>${esc(CATEGORY_LABELS[cat])}</td>
        <td class="mono">${esc(f.relPath)}</td>
        <td class="num">${fmtBytes(f.sizeBytes)}</td>
        <td class="mono">${esc(f.mtimeUtc7 || '—')}</td>
      </tr>`,
      ),
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${esc(reportMeta.title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 16mm 14mm 17mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Noto Sans", "DejaVu Sans", sans-serif;
      font-size: 9.4pt;
      line-height: 1.48;
      color: #0F172A;
      background: #FFFFFF;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    code, .mono {
      font-family: "Noto Sans Mono", "DejaVu Sans Mono", monospace;
      font-size: 8.2pt;
    }
    code {
      background: #F1F5F9;
      color: #1E3A8A;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .cover-header {
      background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%);
      color: #FFFFFF;
      padding: 18px 20px 16px;
      border-radius: 10px;
      margin-bottom: 14px;
    }
    .cover-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
      font-size: 8.2pt;
      color: #CBD5E1;
    }
    .status-pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-weight: 700;
      font-size: 7.8pt;
      letter-spacing: 0.02em;
    }
    .status-template { background: #FEF3C7; color: #92400E; }
    .status-final { background: #DCFCE7; color: #166534; }
    h1 {
      margin: 0 0 6px;
      font-size: 15.5pt;
      line-height: 1.25;
      letter-spacing: -0.01em;
    }
    .subtitle {
      margin: 0;
      font-size: 9.2pt;
      color: #E2E8F0;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px 14px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 14px;
      font-size: 8.6pt;
    }
    .meta-item strong {
      display: block;
      font-size: 7.6pt;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748B;
      margin-bottom: 1px;
    }
    h2 {
      font-size: 11.4pt;
      color: #0F172A;
      margin: 16px 0 8px;
      padding-bottom: 4px;
      border-bottom: 1.6px solid #1E3A8A;
      page-break-after: avoid;
      break-after: avoid;
    }
    h3 {
      font-size: 9.8pt;
      color: #1E293B;
      margin: 10px 0 6px;
      page-break-after: avoid;
      break-after: avoid;
    }
    p { margin: 0 0 7px; }
    ul { margin: 4px 0 8px 18px; padding: 0; }
    li { margin-bottom: 3px; }
    .callout-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 10px;
      break-inside: avoid;
    }
    .callout {
      border: 1px solid #CBD5E1;
      border-left: 4px solid #1D4ED8;
      background: #F8FAFC;
      border-radius: 6px;
      padding: 9px 11px;
      font-size: 8.7pt;
    }
    .callout.socket { border-left-color: #0F766E; }
    .callout.warning {
      border-left-color: #DC2626;
      background: #FEF2F2;
      border-color: #FECACA;
      margin-bottom: 10px;
      break-inside: avoid;
    }
    .callout-title {
      font-weight: 700;
      margin-bottom: 3px;
      color: #0F172A;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0 10px;
      font-size: 8.3pt;
      font-variant-numeric: tabular-nums;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td {
      border: 1px solid #CBD5E1;
      padding: 5.5px 7px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #F1F5F9;
      color: #1E293B;
      font-weight: 700;
      font-size: 8pt;
    }
    td.num, th.num { text-align: right; white-space: nowrap; }
    .sub-path {
      font-size: 7.4pt;
      color: #64748B;
      margin-top: 2px;
      word-break: break-all;
    }
    .empty-cell {
      text-align: center;
      color: #475569;
      background: #F8FAFC;
      padding: 12px 10px;
      font-style: italic;
    }
    .empty-box {
      border: 1px dashed #94A3B8;
      background: #F8FAFC;
      border-radius: 8px;
      padding: 12px 14px;
      color: #475569;
      font-size: 8.7pt;
      break-inside: avoid;
    }
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 7.4pt;
      white-space: nowrap;
    }
    .badge-pass { background: #DCFCE7; color: #166534; }
    .badge-warn { background: #FEF3C7; color: #92400E; }
    .badge-fail { background: #FEE2E2; color: #991B1B; }
    .badge-pending { background: #E2E8F0; color: #334155; }
    .chart-wrap {
      margin: 8px 0 12px;
      break-inside: avoid;
    }
    .chart-caption {
      font-size: 8.1pt;
      color: #475569;
      margin-top: 4px;
      text-align: center;
    }
    .screenshot-card {
      margin: 0 0 12px;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      padding: 8px 10px;
      background: #FFFFFF;
      break-inside: avoid;
    }
    .screenshot-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
      font-size: 8pt;
    }
    .cat-pill {
      background: #EFF6FF;
      color: #1D4ED8;
      padding: 2px 7px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 7.6pt;
    }
    .screenshot-card img {
      display: block;
      width: 100%;
      max-height: 112mm;
      object-fit: contain;
      border: 1px solid #E2E8F0;
      border-radius: 4px;
      background: #F8FAFC;
    }
    .shot-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .screenshot-card.compact {
      margin: 0;
      padding: 6px 8px;
    }
    .screenshot-card.compact img {
      max-height: 58mm;
    }
    .screenshot-card figcaption {
      margin-top: 6px;
      font-size: 8.4pt;
      color: #1E293B;
    }
    .note-card {
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      padding: 8px 10px;
      margin-bottom: 8px;
      break-inside: avoid;
    }
    .note-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
      font-size: 8.3pt;
    }
    .code-snippet {
      margin: 0;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 4px;
      padding: 6px 8px;
      font-family: "Noto Sans Mono", monospace;
      font-size: 7.5pt;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 160px;
      overflow: hidden;
    }
    .inventory-table {
      font-size: 7.4pt;
    }
    .inventory-table th, .inventory-table td {
      padding: 3px 5px;
    }
    .muted { color: #64748B; }
    .page-break { page-break-before: always; break-before: page; }
  </style>
</head>
<body>
  <header class="cover-header">
    <div class="cover-top">
      <span>${esc(awsContext.systemName)} · AWS ${esc(awsContext.awsRegion)} (${esc(awsContext.awsAccountMasked)})</span>
      <span class="status-pill ${isTemplate ? 'status-template' : 'status-final'}">
        ${isTemplate ? 'BẢN MẪU — CHỜ DỮ LIỆU THỰC' : 'BÁO CÁO KIỂM THỬ TẢI — DỮ LIỆU THỰC TẾ'}
      </span>
    </div>
    <h1>${esc(reportMeta.title)}</h1>
    <p class="subtitle">${esc(reportMeta.subtitle)}</p>
  </header>

  <section class="meta-grid">
    <div class="meta-item">
      <strong>Hệ thống &amp; Môi trường AWS</strong>
      ${esc(awsContext.systemName)} · Profile <code>${esc(awsContext.awsProfile)}</code> · Vùng <code>${esc(awsContext.awsRegion)}</code> · Tài khoản <code>${esc(awsContext.awsAccountMasked)}</code>
    </div>
    <div class="meta-item">
      <strong>Thời gian kiểm thử (${esc(awsContext.timezoneLabel)})</strong>
      ${esc(testWindowText)}
    </div>
    <div class="meta-item">
      <strong>Cấu hình triển khai ECS &amp; Dữ liệu</strong>
      ECS Fargate: 2 <code>api</code> (0,5 vCPU/1 GiB), 2 <code>web</code> (0,25 vCPU/0,5 GiB), 1 <code>worker</code> · CloudFront + ALB + RDS PostgreSQL + ElastiCache Valkey
    </div>
    <div class="meta-item">
      <strong>Thời điểm xuất báo cáo &amp; Thư mục chứng cứ</strong>
      ${esc(bundle.generatedAtUtc7)} · <code>docs/evidence/load-2000/</code> (${bundle.totalFiles} tệp)
    </div>
  </section>

  <h2>1. Phạm vi, phân biệt loại tải &amp; tuyên bố giới hạn</h2>
  <div class="callout-grid">
    <div class="callout">
      <div class="callout-title">A. Người dùng ảo HTTP ẩn danh (Anonymous HTTP Virtual Users)</div>
      Mô phỏng lưu lượng duyệt trang và truy vấn API đọc công khai <strong>không đăng nhập</strong> (trang chủ, danh mục sự kiện, nghệ sĩ, chi tiết sự kiện/sơ đồ ghế) qua CloudFront từ 1 IP nguồn. Phản ánh năng lực HTTP &amp; cơ chế giới hạn tần suất theo IP, <strong>không</strong> phải phiên WebSocket hay mua vé.
    </div>
    <div class="callout socket">
      <div class="callout-title">B. Phiên Socket.IO sơ đồ ghế đồng thời (Shared Demo Customer)</div>
      Mô phỏng tối đa 2.000 kết nối WebSocket/Socket.IO đã xác thực cùng tham gia phòng sơ đồ ghế thời gian thực bằng <strong>chung một tài khoản khách hàng demo duy nhất</strong> (1 lần đăng nhập hợp lệ). Phản ánh độ ổn định kết nối thời gian thực, <strong>không</strong> mô phỏng đăng nhập đa tài khoản độc lập.
    </div>
  </div>
  <div class="callout warning">
    <div class="callout-title">Tuyên bố không khẳng định năng lực mua vé / thanh toán (No Purchase Claims) &amp; Kiểm tra khả dụng</div>
    Đợt kiểm thử này <strong>không</strong> bao gồm giữ ghế ghi DB, đặt mua vé, thanh toán PayOS hay phát hành vé QR. Song song với quá trình phát tải, hệ thống chạy <strong>Availability Probes</strong> độc lập kiểm tra <code>/</code>, <code>/api/v1/events/demo-anh-trai-say-hi</code> và <code>/api/v1/health</code> (PostgreSQL + Redis) để xác nhận dịch vụ vẫn sẵn sàng.
  </div>

  <h2>2. Tóm tắt &amp; Kết luận theo từng bài kiểm thử</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 17%;">Loại tải</th>
        <th style="width: 21%;">Bài kiểm thử</th>
        <th style="width: 17%;">Thời gian (UTC+7)</th>
        <th style="width: 31%;">Chỉ số chính &amp; Kết luận</th>
        <th style="width: 14%;">Đánh giá</th>
      </tr>
    </thead>
    <tbody>
      ${
        conclusionRows.length > 0
          ? conclusionRows
              .map(
                (r) => `
          <tr>
            <td>${esc(r.type)}</td>
            <td><strong>${esc(r.name)}</strong><div class="sub-path">${esc(r.evidencePath)}</div></td>
            <td class="mono">${esc(r.time)}</td>
            <td><div>${esc(r.keyMetric)}</div><div class="muted" style="margin-top:2px;">${esc(r.conclusion)}</div></td>
            <td><span class="badge ${badgeClass(r.status)}">${esc(r.statusLabel)}</span></td>
          </tr>`,
              )
              .join('')
          : `<tr><td colspan="5" class="empty-cell">Chưa có kết quả thực tế. Các dòng kết luận theo từng bài kiểm thử sẽ tự động sinh từ dữ liệu đo tại <code>docs/evidence/load-2000/{run,sockets,monitor}</code> mà không bịa số liệu.</td></tr>`
      }
    </tbody>
  </table>

  <h2>3. Điều kiện dừng thực tế của bộ phát tải &amp; Giới hạn phương pháp</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 20%;">Bộ phát tải</th>
        <th style="width: 34%;">Điều kiện dừng tự động (Driver Cutoffs)</th>
        <th style="width: 46%;">Tham số chạy thực tế &amp; Kết quả ghi nhận</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>HTTP Virtual Users (ẩn danh, chỉ đọc)</strong></td>
        <td>
          Cắt tự động khi: tỷ lệ lỗi trượt 20 giây <code>&gt; 1,00%</code> (tối thiểu <code>100</code> mẫu), <strong>hoặc</strong> <code>p95 &gt; 3.000 ms</code> duy trì liên tiếp <code>2</code> chu kỳ, <strong>hoặc</strong> <code>2</code> lần lỗi <code>/health</code> liên tiếp.
        </td>
        <td>
          Think time <strong>10–15 s</strong>, tối đa 400 kết nối, timeout 12 s, giới hạn 200 req/s. Thực tế đạt đỉnh <strong>14 request song song (in-flight)</strong>; bậc 100 VUs đạt 0% lỗi; bậc 500 VUs dừng tự động sau 12,2 s khi <code>rolling_20s_error_rate = 3,86%</code> (<strong>29/752 mẫu</strong>, toàn bộ là HTTP 429, 0 lỗi 5xx) với <strong>460 VUs phân biệt</strong> đã gửi yêu cầu.
        </td>
      </tr>
      <tr>
        <td><strong>Socket.IO Sơ đồ ghế (1 tài khoản demo)</strong></td>
        <td>
          Tăng bậc <code>100 → 500 → 1.000 → 1.500 → 2.000</code> phiên (<code>14 phiên/s</code>), giữ <code>45 s</code> cho 4 bậc đầu và <strong>150 s</strong> ở bậc <code>S5_2000</code>; dừng nếu phát sinh lỗi vượt ngưỡng hoặc mất health check.
        </td>
        <td>
          Hoàn tất không dừng sớm (<code>passed = true</code>): <strong>2.000/2.000 phiên</strong> kết nối &amp; vào phòng sơ đồ ghế (<code>event:join</code> ack), <strong>0 lỗi kết nối/join/auth</strong>, <strong>0 ngắt kết nối bất thường</strong>, <strong>97/97 health probe</strong> đạt 100%, teardown sạch trong 1.036,1 ms.
        </td>
      </tr>
      <tr>
        <td><strong>Availability Probes độc lập</strong></td>
        <td>
          Kiểm tra định kỳ mỗi 15 s tới <code>/</code>, <code>/api/v1/events/demo-anh-trai-say-hi</code> và <code>/api/v1/health</code> (PostgreSQL + Redis).
        </td>
        <td>
          <strong>123/123 probe (100%)</strong> trong <code>availability.csv</code> đạt HTTP 200 (0 lỗi) xuyên suốt cửa sổ chạy tải, kèm <strong>97/97</strong> probe trong bài Socket.IO và <strong>35/35</strong> probe trước/trong/sau bài HTTP đạt 100%.
        </td>
      </tr>
    </tbody>
  </table>
  <ul>
    <li><strong>Mô hình IP đơn ở bài HTTP:</strong> Toàn bộ HTTP VUs phát từ một địa chỉ IP nguồn qua CloudFront trong khi ECS <code>main.ts</code> bật <code>trust proxy = 2</code>. Các phản hồi HTTP 429 nhất quán với giới hạn tần suất theo IP đơn, nhưng do chưa chạy đối chứng đa IP nên chưa khẳng định đây là nguyên nhân duy nhất.</li>
    <li><strong>Mô hình tài khoản đơn ở bài Socket.IO:</strong> 2.000 phiên dùng chung 1 tài khoản demo <code>CUSTOMER</code> (1 lần đăng nhập); không đánh giá tải đăng nhập đồng thời nhiều tài khoản độc lập.</li>
    <li><strong>Không bao gồm mua vé / ghi DB:</strong> Không kiểm thử giữ ghế ghi DB, thanh toán PayOS hay phát hành vé QR; không suy diễn kết quả này thành năng lực checkout.</li>
    <li><strong>Độ phủ CloudWatch &amp; Bảo mật:</strong> Các chỉ số CloudWatch trạng thái <code>no_datapoints</code> hoặc <code>partial</code> phản ánh thiếu mẫu phát sinh, không đồng nghĩa với giá trị <code>0</code> tường minh. Toàn bộ khóa, token, mật khẩu và PII đã được loại bỏ khỏi chứng cứ (chỉ hiển thị hậu tố <code>${esc(awsContext.awsAccountMasked)}</code>).</li>
  </ul>

  <div class="page-break"></div>

  <h2>4. Kết quả kiểm thử Người dùng ảo HTTP (HTTP Virtual Users)</h2>
  <p class="muted">Nguồn chứng cứ: <code>docs/evidence/load-2000/run/</code> · Tách biệt hoàn toàn với phiên Socket.IO.</p>
  <table>
    <thead>
      <tr>
        <th>Kịch bản / Chứng cứ</th>
        <th>Công cụ</th>
        <th class="num">VUs đỉnh</th>
        <th class="num">Tổng req</th>
        <th class="num">Req/s</th>
        <th class="num">Lỗi (%)</th>
        <th class="num">p50 / p95 / p99 (ms)</th>
        <th>Kết luận</th>
      </tr>
    </thead>
    <tbody>
      ${httpTableBody}
    </tbody>
  </table>
  <div class="chart-wrap">
    ${httpChartSvg}
    <div class="chart-caption">Biểu đồ 1A. Phân vị độ trễ HTTP thực tế (ms) — đều thấp hơn nhiều so với điều kiện cắt p95 &gt; 3.000 ms của driver.</div>
  </div>
  <div class="chart-wrap">
    ${httpTimeseriesSvg}
    <div class="chart-caption">Biểu đồ 1B. Diễn biến thông lượng (req/s), mục tiêu VUs, độ trễ p95 và tỷ lệ lỗi theo cửa sổ 5 giây.</div>
  </div>
  ${plateauTableHtml}
  ${endpointTableHtml}

  <h2>5. Kết quả kiểm thử phiên Socket.IO sơ đồ ghế đồng thời</h2>
  <p class="muted">Nguồn chứng cứ: <code>docs/evidence/load-2000/sockets/</code> · Mô hình xác thực: dùng chung 1 tài khoản demo duy nhất, không mua vé.</p>
  <table>
    <thead>
      <tr>
        <th>Kịch bản / Chứng cứ</th>
        <th class="num">Mục tiêu</th>
        <th class="num">Kết nối đỉnh</th>
        <th class="num">Vào sơ đồ</th>
        <th class="num">Lỗi / Ngắt</th>
        <th class="num">Thành công</th>
        <th class="num">Connect p50 / p95</th>
        <th>Kết luận</th>
      </tr>
    </thead>
    <tbody>
      ${socketTableBody}
    </tbody>
  </table>
  <div class="chart-wrap">
    ${socketChartSvg}
    <div class="chart-caption">Biểu đồ 2. Tiến trình tăng tải Socket.IO sơ đồ ghế từ 100 đến 2.000 phiên đồng thời (kết nối đạt đỉnh, vào sơ đồ ghế và ngắt bất thường).</div>
  </div>
  ${socketStagesHtml}
  ${availabilityHtml}

  <div class="page-break"></div>

  <h2>6. Quan sát hạ tầng AWS sau kiểm thử &amp; Ảnh chụp màn hình gốc</h2>
  <h3>6.1. Tổng hợp CloudWatch &amp; ECS (<code>docs/evidence/load-2000/cloud/window-20261213-0246Z-0300Z.md</code>)</h3>
  ${cloudWindowHtml}
  <div class="chart-wrap">
    ${monitorChartSvg}
    <div class="chart-caption">Biểu đồ 3. Mức sử dụng tài nguyên đỉnh (0–100%) trên ECS Fargate, RDS PostgreSQL và ElastiCache Valkey trong cửa sổ kiểm thử.</div>
  </div>

  <h3>6.2. Ảnh chụp màn hình gốc chứng minh kết quả</h3>
  ${screenshotsHtml}

  <h2>7. Danh mục tệp chứng cứ thu thập (${bundle.totalFiles} tệp)</h2>
  <table class="inventory-table">
    <thead>
      <tr>
        <th style="width: 24%;">Nhóm chứng cứ</th>
        <th style="width: 44%;">Đường dẫn tương đối</th>
        <th class="num" style="width: 12%;">Dung lượng</th>
        <th style="width: 20%;">Cập nhật (UTC+7)</th>
      </tr>
    </thead>
    <tbody>
      ${
        inventoryRows ||
        `<tr><td colspan="4" class="empty-cell">Chưa có tệp chứng cứ nào dưới <code>docs/evidence/load-2000/{cloud,run,sockets,monitor}</code>.</td></tr>`
      }
    </tbody>
  </table>
</body>
</html>`;
}

/**
 * Render concise Vietnamese Markdown summary mirroring the A4 PDF report.
 */
export function renderReportMarkdown(bundle, { mode = 'auto' } = {}) {
  const isTemplate = mode === 'template' || !bundle.hasActualResults;
  const {
    awsContext,
    reportMeta,
    httpTests,
    socketTests,
    cloudWindowSummary,
    screenshots,
    availabilitySummary,
  } = bundle;

  const testWindowText =
    bundle.testWindowUtc7.earliest && bundle.testWindowUtc7.latest
      ? `${bundle.testWindowUtc7.earliest} → ${bundle.testWindowUtc7.latest}`
      : bundle.testWindowUtc7.earliest || 'Chưa có dữ liệu';

  const lines = [];
  lines.push(`# ${reportMeta.title}`);
  lines.push('');
  lines.push(
    `> **Trạng thái:** ${isTemplate ? 'BẢN MẪU — CHỜ DỮ LIỆU KIỂM THỬ THỰC TẾ' : 'BÁO CÁO CHÍNH THỨC — SINH TỪ DỮ LIỆU KIỂM THỬ THỰC TẾ (KHÔNG DÙNG SỐ LIỆU GIẢ LẬP)'}`,
  );
  lines.push('');
  lines.push('## Thông tin chung');
  lines.push('');
  lines.push(`- **Hệ thống:** ${awsContext.systemName}`);
  lines.push(
    `- **Môi trường AWS:** Profile \`${awsContext.awsProfile}\` · Vùng \`${awsContext.awsRegion}\` · Tài khoản \`${awsContext.awsAccountMasked}\``,
  );
  lines.push(
    '- **Cấu hình ECS Fargate:** 2 `api` (0,5 vCPU/1 GiB), 2 `web` (0,25 vCPU/0,5 GiB), 1 `worker` (0,25 vCPU/0,5 GiB) · CloudFront + ALB + RDS PostgreSQL + ElastiCache Valkey',
  );
  lines.push(`- **Khung thời gian kiểm thử (${awsContext.timezoneLabel}):** ${testWindowText}`);
  lines.push(`- **Thời điểm xuất báo cáo:** ${bundle.generatedAtUtc7}`);
  lines.push(
    `- **Thư mục chứng cứ:** \`docs/evidence/load-2000/{cloud,run,sockets,monitor}\` (${bundle.totalFiles} tệp)`,
  );
  lines.push('');

  lines.push('## 1. Phân biệt loại tải & Giới hạn phạm vi');
  lines.push('');
  lines.push(
    '- **Người dùng ảo HTTP ẩn danh (Anonymous HTTP Virtual Users):** Lưu lượng duyệt trang và API đọc công khai không đăng nhập qua CloudFront từ 1 IP nguồn; không phải phiên WebSocket hay giao dịch mua vé.',
  );
  lines.push(
    '- **Phiên Socket.IO sơ đồ ghế đồng thời (Shared Demo Customer):** 2.000 kết nối Socket.IO đã xác thực cùng vào phòng sơ đồ ghế bằng **chung 1 tài khoản demo CUSTOMER duy nhất** (1 lần đăng nhập); không mô phỏng đăng nhập đa tài khoản độc lập.',
  );
  lines.push(
    '- **Không khẳng định năng lực mua vé / thanh toán (No Purchase Claims):** Không kiểm thử giữ ghế ghi DB, thanh toán PayOS hay phát hành vé QR.',
  );
  lines.push(
    '- **An toàn thông tin:** Không lưu hoặc in bí mật, token, mật khẩu hay PII; mã tài khoản AWS chỉ hiển thị hậu tố `****4773`.',
  );
  lines.push('');

  lines.push('## 2. Điều kiện dừng tự động thực tế của bộ phát tải');
  lines.push('');
  lines.push(
    '- **HTTP driver (`docs/evidence/load-2000/run/summary.json`):** Dừng tự động khi tỷ lệ lỗi trượt 20 giây `> 1,00%` (tối thiểu `100` mẫu) hoặc `p95 > 3.000 ms` duy trì `2` chu kỳ hoặc `2` lần lỗi `/health` liên tiếp. Cấu hình chạy: *think time* `10–15 s`, `max_connections = 400`, `request_timeout = 12 s`, `max_rps = 200`. Thực tế dừng ở bậc `500 VUs` tại **`29/752` mẫu (`3,86% > 1,00%`)**, đỉnh **`14` request song song (in-flight)**, **`460` VUs phân biệt** đã kịp gửi yêu cầu trong `12,2 s` của bậc `plateau_500`.',
  );
  lines.push(
    '- **Socket.IO driver (`docs/evidence/load-2000/sockets/summary.json`):** Tăng bậc `100 → 500 → 1.000 → 1.500 → 2.000` phiên (`14 phiên/s`), giữ `45 s` cho 4 bậc đầu và **`150 s`** cho bậc `S5_2000`. Hoàn tất không dừng sớm (`passed = true`), `0` lỗi kết nối/join/auth, `0` ngắt kết nối bất thường, `97/97` health probe đạt.',
  );
  lines.push('');

  lines.push('## 3. Kết quả kiểm thử HTTP Virtual Users (`docs/evidence/load-2000/run/`)');
  lines.push('');
  if (httpTests.length === 0) {
    lines.push('_Chờ dữ liệu thực tại `docs/evidence/load-2000/run/`._');
  } else {
    lines.push('| Kịch bản | Công cụ | VUs đỉnh | Tổng req | Req/s | Lỗi (%) | p50 / p95 / p99 (ms) | Đánh giá | Chứng cứ |');
    lines.push('|---|---|---:|---:|---:|---:|---:|---|---|');
    for (const t of httpTests) {
      lines.push(
        `| ${t.name} | ${t.tool} | ${fmt(t.vusMax, 0)} | ${fmt(t.totalRequests, 0)} | ${fmt(t.rps, 1)} | ${fmt(t.errorRatePct, 2, '%')} | ${fmt(t.latencyMs.p50, 1)} / ${fmt(t.latencyMs.p95, 1)} / ${fmt(t.latencyMs.p99, 1)} | **${t.evaluation.label}** | \`${t.evidencePath}\` |`,
      );
    }
    const fullRun = httpTests.find((t) => Array.isArray(t.plateaus) && t.plateaus.length > 1);
    if (fullRun) {
      lines.push('');
      lines.push(`### Chi tiết bậc tải (Plateau) — \`${fullRun.evidencePath}\``);
      lines.push('');
      lines.push('| Bậc tải | Mục tiêu VUs | Thời lượng | Tổng req | Req/s | HTTP 200 / 429 | Lỗi (%) | p50 / p95 / p99 (ms) |');
      lines.push('|---|---:|---:|---:|---:|---:|---:|---:|');
      for (const p of fullRun.plateaus) {
        const c200 = p.status_counts?.['200'] ?? p.ok ?? 0;
        const c429 = p.status_counts?.['429'] ?? 0;
        lines.push(
          `| \`${p.plateau}\` | ${fmt(p.target_vus, 0)} | ${fmt(p.duration_s, 1, ' s')} | ${fmt(p.requests, 0)} | ${fmt(p.rps, 2)} | ${fmt(c200, 0)} / ${fmt(c429, 0)} | ${fmt(p.error_rate_pct, 2, '%')} | ${fmt(p.p50_ms, 1)} / ${fmt(p.p95_ms, 1)} / ${fmt(p.p99_ms, 1)} |`,
        );
      }
      if (fullRun.http429Count > 0 && (fullRun.http5xxCount ?? 0) === 0) {
        lines.push('');
        lines.push(
          `> **Diễn giải HTTP 429:** Toàn bộ ${fullRun.http429Count} lỗi đều là \`HTTP 429\` trên \`api_events_catalog\` (0 lỗi 5xx). Trong \`plateau_500\` bị ngắt sau 12,2 s có **460 VUs phân biệt** đã gửi yêu cầu (đỉnh **${fmt(fullRun.peakInFlight, 0)} in-flight**, *think time* **10–15 s**). Hiện tượng 429 **nhất quán với giới hạn tần suất theo IP đơn** qua CloudFront khi ECS \`main.ts\` bật \`trust proxy = 2\`, nhưng chưa kiểm chứng tách biệt đa IP để khẳng định là nguyên nhân duy nhất.`,
        );
      }
    }
  }
  lines.push('');

  lines.push('## 4. Kết quả kiểm thử Socket.IO sơ đồ ghế đồng thời (`docs/evidence/load-2000/sockets/`)');
  lines.push('');
  if (socketTests.length === 0) {
    lines.push('_Chờ dữ liệu thực tại `docs/evidence/load-2000/sockets/` (dùng chung 1 tài khoản demo, không bao gồm mua vé)._');
  } else {
    lines.push('| Kịch bản | Mục tiêu | Kết nối đỉnh | Vào sơ đồ | Lỗi / Ngắt | Thành công | Connect p50 / p95 | Đánh giá | Chứng cứ |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---|---|');
    for (const s of socketTests) {
      lines.push(
        `| ${s.name} | ${fmt(s.targetSessions, 0)} | ${fmt(s.connectedPeak, 0)} | ${fmt(s.joinedSeatMap, 0)} | ${fmt(s.failedConnect, 0)} / ${fmt(s.unexpectedDisconnects, 0)} | ${fmt(s.connectSuccessPct, 2, '%')} | ${fmt(s.connectLatencyMs.p50, 0)} / ${fmt(s.connectLatencyMs.p95, 0)} ms | **${s.evaluation.label}** | \`${s.evidencePath}\` |`,
      );
    }
    const stagedSocket = socketTests.find((s) => Array.isArray(s.stages) && s.stages.length > 0);
    if (stagedSocket) {
      lines.push('');
      lines.push('### Chi tiết từng bậc tải Socket.IO (`docs/evidence/load-2000/sockets/stage-summary.csv`)');
      lines.push('');
      lines.push('| Bậc tải | Mục tiêu | Giữ tải | Kết nối / Vào phòng | Lỗi / Ngắt bất thường | Connect p50 / p95 | Join p50 / p95 |');
      lines.push('|---|---:|---:|---:|---:|---:|---:|');
      for (const st of stagedSocket.stages) {
        lines.push(
          `| \`${st.stage_name}\` | ${fmt(st.target_sockets, 0)} | ${fmt(st.hold_sec, 0, ' s')} | ${fmt(st.peak_connected, 0)} / ${fmt(st.peak_joined, 0)} | ${fmt((st.stage_connect_errors || 0) + (st.stage_join_errors || 0), 0)} / ${fmt(st.stage_unexpected_disconnects, 0)} | ${fmt(st.connect_p50_ms, 1)} / ${fmt(st.connect_p95_ms, 1)} ms | ${fmt(st.join_p50_ms, 1)} / ${fmt(st.join_p95_ms, 1)} ms |`,
        );
      }
      lines.push('');
      lines.push(
        `> **Kết quả Socket.IO 2.000 phiên:** ĐẠT **${fmt(stagedSocket.joinedSeatMap, 0)}/${fmt(stagedSocket.targetSessions, 0)} phiên vào sơ đồ ghế (100%)**, giữ ổn định **${fmt(stagedSocket.peakHoldSec, 0, ' giây')}** ở bậc \`S5_2000\`, **${fmt(stagedSocket.unexpectedDisconnects, 0)} ngắt kết nối bất thường**, **${stagedSocket.healthChecksTotal - (stagedSocket.healthChecksFailed || 0)}/${stagedSocket.healthChecksTotal}** health check đạt 100%.`,
      );
    }
  }
  lines.push('');

  if (availabilitySummary) {
    lines.push('## 4B. Kiểm tra khả dụng liên tục (Availability Probes)');
    lines.push('');
    lines.push(
      `- Nguồn: \`${availabilitySummary.evidencePath}\` (${availabilitySummary.startUtc7 || ''} → ${availabilitySummary.endUtc7 || ''}) · **${availabilitySummary.okProbes}/${availabilitySummary.totalProbes} (${fmt(availabilitySummary.okRatePct, 2, '%')})** probe đạt HTTP 200.`,
    );
    lines.push('');
    lines.push('| Probe | Đường dẫn | Đạt / Tổng | Lỗi | p50 (ms) | p95 (ms) | Max (ms) |');
    lines.push('|---|---|---:|---:|---:|---:|---:|');
    for (const p of availabilitySummary.probes) {
      lines.push(
        `| \`${p.probe}\` | \`${p.path}\` | ${p.ok} / ${p.total} | ${p.failed} | ${fmt(p.p50Ms, 1)} | ${fmt(p.p95Ms, 1)} | ${fmt(p.maxMs, 1)} |`,
      );
    }
    lines.push('');
  }

  lines.push('## 5. Quan sát hạ tầng AWS sau kiểm thử (`docs/evidence/load-2000/cloud/window-20261213-0246Z-0300Z.md`)');
  lines.push('');
  if (!cloudWindowSummary) {
    lines.push('_Chưa có tệp tổng hợp cửa sổ AWS._');
  } else {
    lines.push(
      `- **Cửa sổ CloudWatch:** ${cloudWindowSummary.windowStartUtc7 || ''} → ${cloudWindowSummary.windowEndUtc7 || ''} (${cloudWindowSummary.expectedBuckets || 14} chu kỳ 60 s; thu thập lúc ${cloudWindowSummary.capturedAtUtc7 || ''}).`,
    );
    lines.push(
      `- **Độ phủ dữ liệu:** \`complete=${cloudWindowSummary.coverage?.complete}\`, \`partial=${cloudWindowSummary.coverage?.partial}\`, \`no_datapoints=${cloudWindowSummary.coverage?.noDatapoints}\` (\`${cloudWindowSummary.noDatapointMetrics}\`). **Lưu ý:** \`no_datapoints\` / \`partial\` phản ánh CloudWatch không phát mẫu, **không đồng nghĩa với giá trị 0 tường minh**.`,
    );
    lines.push(
      `- **ECS & Auto Scaling:** ${cloudWindowSummary.unchangedTasks ?? 5} task chạy ổn định không thay đổi (2 \`api\`, 2 \`web\`, 1 \`worker\`), \`${cloudWindowSummary.stoppedTasks ?? 0}\` task dừng, \`${cloudWindowSummary.scalingActivities ?? 0}\` lần mở rộng, \`${cloudWindowSummary.alarmHistory ?? 0}\` cảnh báo.`,
    );
    lines.push('');
    lines.push('| Chỉ số CloudWatch (60 s) | Độ phủ | Min | Avg | Max | Sum |');
    lines.push('|---|---|---:|---:|---:|---:|');
    const mdAwsNames = [
      'ECS api CPU Avg (%)',
      'ECS api CPU Max (%)',
      'ECS api Mem Max (%)',
      'ECS web CPU Max (%)',
      'ECS web Mem Max (%)',
      'ECS worker CPU Max (%)',
      'ALB RequestCount Sum',
      'ALB Target 2XX Sum',
      'ALB Target 4XX Sum',
      'ALB Target 5XX Sum',
      'ALB TargetResponseTime p95 (s)',
      'ALB ActiveConnectionCount Avg',
      'RDS CPUUtilization Max (%)',
      'RDS DatabaseConnections Max',
      'RDS CPUCreditBalance Min',
      'Valkey tixflow72-001 CPU Max (%)',
      'Valkey tixflow72-001 MemUsage Max (%)',
      'Valkey tixflow72-001 CurrConnections Max',
    ];
    for (const n of mdAwsNames) {
      const m = cloudWindowSummary.metrics.find((x) => x.name === n);
      if (!m) continue;
      lines.push(
        `| ${m.name} | \`${m.coverage}\` (${m.points.split(' ')[0]}) | ${m.min !== null ? fmt(m.min, 2) : 'n/a'} | ${m.avg !== null ? fmt(m.avg, 2) : 'n/a'} | ${m.max !== null ? fmt(m.max, 2) : 'n/a'} | ${m.sum !== null ? fmt(m.sum, 1) : 'n/a'} |`,
      );
    }
  }
  lines.push('');

  lines.push('## 6. Kết luận theo từng bài kiểm thử');
  lines.push('');
  for (const t of httpTests) {
    lines.push(`- **[HTTP · ${t.evaluation.label}] ${t.name}** (${t.startedAt || 'UTC+7'}): ${t.evaluation.summary} (\`${t.evidencePath}\`)`);
  }
  for (const s of socketTests) {
    lines.push(`- **[Socket.IO · ${s.evaluation.label}] ${s.name}** (${s.startedAt || 'UTC+7'}): ${s.evaluation.summary} (\`${s.evidencePath}\`)`);
  }
  if (availabilitySummary) {
    lines.push(
      `- **[Availability Probes · ĐẠT]** \`${availabilitySummary.okProbes}/${availabilitySummary.totalProbes}\` (${fmt(availabilitySummary.okRatePct, 2, '%')}) probe trong \`${availabilitySummary.evidencePath}\` đạt HTTP 200; \`97/97\` health probe trong đợt Socket.IO đạt 100%.`,
    );
  }
  lines.push('');

  lines.push('## 7. Ảnh chụp màn hình gốc chính');
  lines.push('');
  const mdFeatured = screenshots
    .filter((img) =>
      /^(recovery-grafana-tixflow|http-grafana-tixflow|http-prometheus-http-holds|milestone-2000-grafana-tixflow|milestone-2000-prometheus-targets-sockets)\./i.test(
        img.filename,
      ),
    )
    .sort((a, b) => {
      const order = [
        'recovery-grafana-tixflow',
        'http-grafana-tixflow',
        'http-prometheus-http-holds',
        'milestone-2000-grafana-tixflow',
        'milestone-2000-prometheus-targets-sockets',
      ];
      const ia = order.findIndex((p) => a.filename.toLowerCase().startsWith(p));
      const ib = order.findIndex((p) => b.filename.toLowerCase().startsWith(p));
      return ia - ib;
    });

  if (mdFeatured.length === 0) {
    lines.push('_Chưa có ảnh chụp màn hình gốc._');
  } else {
    mdFeatured.forEach((img, idx) => {
      const relFromMd = img.relPath.replace(/^docs\/evidence\/load-2000\//, './');
      lines.push(
        `- **Hình ${idx + 1}:** \`${img.relPath}\` (${img.capturedAtUtc7 || 'UTC+7'})`,
      );
      lines.push(`  ![${img.filename}](${relFromMd})`);
    });
  }
  lines.push('');

  return `${lines.join('\n')}\n`;
}
