import {
  CATEGORIES,
  CATEGORY_LABELS,
  formatUtc7,
  sanitizeText,
} from './booking-report-evidence.mjs';
import {
  renderLocalLatencyChart,
  renderRoomStagesChart,
  renderScaleTimelineChart,
  renderWebTimeseriesChart,
} from './booking-report-charts.mjs';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(val, digits = 1, suffix = '') {
  if (val === null || val === undefined || val === '' || !Number.isFinite(Number(val))) return '—';
  const n = Number(val);
  const str = digits === 0 ? Math.round(n).toLocaleString('vi-VN') : n.toFixed(digits);
  return `${str}${suffix}`;
}

function fmtBytes(bytes) {
  if (!Number.isFinite(Number(bytes))) return '—';
  const b = Number(bytes);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function statusBadge(ok, labelPass = 'ĐẠT', labelFail = 'CẦN XEM XÉT') {
  if (ok === null || ok === undefined) {
    return '<span class="badge badge-pending">CHỜ DỮ LIỆU</span>';
  }
  return ok
    ? `<span class="badge badge-pass">${esc(labelPass)}</span>`
    : `<span class="badge badge-fail">${esc(labelFail)}</span>`;
}

function renderPendingBanner(categoryKey, expectedPath) {
  return `
    <div class="callout callout-pending">
      <strong>Chưa thu thập dữ liệu thực tế (${esc(categoryKey)})</strong>
      Hiện chưa phát hiện tệp kết quả tại <code>${esc(expectedPath)}</code>. Báo cáo không chèn số liệu giả lập hay giá trị giữ chỗ.
    </div>`;
}

function renderAwsSectionHtml(aws) {
  if (!aws.present) {
    return renderPendingBanner('aws', 'docs/evidence/booking-2000/aws/baseline.json');
  }
  const snap = aws.post || aws.baseline;
  const baseline = aws.baseline;
  const rowsServices = (snap?.ecsServices || [])
    .map(
      (s) => `
      <tr>
        <td><code>${esc(s.name)}</code></td>
        <td>${esc(s.status)}</td>
        <td><code>${esc(s.taskDef)}</code></td>
        <td class="num">${fmt(s.desired, 0)} / ${fmt(s.running, 0)} / ${fmt(s.pending, 0)}</td>
      </tr>`,
    )
    .join('');

  const rowsTg = (snap?.targetGroups || [])
    .map(
      (tg) => `
      <tr>
        <td><code>${esc(tg.name)}</code></td>
        <td class="num">${fmt(tg.port, 0)}</td>
        <td><code>${esc(tg.healthCheckPath)}</code></td>
        <td class="num">${fmt(tg.healthyCount, 0)} / ${fmt(tg.totalTargets, 0)}</td>
      </tr>`,
    )
    .join('');

  const rds = snap?.rds;
  const valkey = snap?.valkey;

  return `
    <p class="meta-line">
      Ảnh chụp nền: <strong>${esc(formatUtc7(baseline?.capturedAtUtc))}</strong>
      ${aws.post ? ` · Ảnh chụp sau chạy: <strong>${esc(formatUtc7(aws.post.capturedAtUtc))}</strong>` : ''}
      · Khu vực: <code>${esc(snap?.region || 'ap-southeast-1')}</code>
      · Tài khoản: <code>${esc(snap?.accountMasked || '********4773')}</code>
      · Cụm ECS: <code>${esc(snap?.cluster || 'tixflow72')}</code>
    </p>
    <div class="grid-2">
      <div>
        <h3>Dịch vụ ECS Fargate (${esc(snap?.relPath || 'aws/baseline.json')})</h3>
        <table>
          <thead><tr><th>Dịch vụ</th><th>Trạng thái</th><th>Task Def</th><th class="num">Des / Run / Pend</th></tr></thead>
          <tbody>${rowsServices || '<tr><td colspan="4">Không có bản ghi dịch vụ ECS.</td></tr>'}</tbody>
        </table>
      </div>
      <div>
        <h3>ALB Target Groups &amp; CSDL/Cache</h3>
        <table>
          <thead><tr><th>Target Group</th><th class="num">Cổng</th><th>Health Path</th><th class="num">Healthy</th></tr></thead>
          <tbody>${rowsTg || '<tr><td colspan="4">Không có bản ghi Target Group.</td></tr>'}</tbody>
        </table>
        <ul class="compact-list">
          ${rds ? `<li><strong>RDS</strong> <code>${esc(rds.id)}</code> · ${esc(rds.engine)} · <code>${esc(rds.instanceClass)}</code> · MultiAZ=${rds.multiAz ? 'Có' : 'Không (Single-AZ)'} · ${fmt(rds.storageGib, 0, ' GiB')}</li>` : ''}
          ${valkey ? `<li><strong>ElastiCache Valkey</strong> <code>${esc(valkey.id)}</code> · <code>${esc(valkey.nodeType)}</code> · MultiAZ=${esc(valkey.multiAz)} · AutoFailover=${esc(valkey.autoFailover)}</li>` : ''}
        </ul>
      </div>
    </div>
    <h3>Số liệu CloudWatch của cửa sổ đo</h3>
    ${aws.post ? `<p>Cửa sổ ${esc(formatUtc7(snap.window?.start))} → ${esc(formatUtc7(snap.window?.end))}. Năm task production api/web/worker giữ nguyên. Hai task dừng là máy phát tải tạm. Task bổ sung thuộc thí nghiệm scaling. ALB ghi nhận 1 lỗi ELB 502 ở phút 10:24 UTC+7, cùng khoảng có 1 HTTP 502 phía client. Chưa đủ dữ liệu để xác định nguyên nhân gốc.</p>` : ''}
    <p class="meta-line">Giá trị thiếu điểm dữ liệu được ghi thiếu. Không suy diễn thành số 0. Phân vị HTTP đến từ máy phát tải, CPU và bộ nhớ đến từ CloudWatch.</p>
    <table><thead><tr><th>Chỉ số</th><th>Điểm</th><th>Độ phủ</th><th>Trung bình</th><th>Cao nhất</th></tr></thead><tbody>${(snap?.cwMetrics||[]).filter(m=>/ECS.*CPU|ECS.*Mem|RDS.*CPU|RDS.*Connections|ALB.*5XX|HealthyHostCount Min/.test(m.label)).map(m=>`<tr><td>${esc(m.label)}</td><td class="num">${fmt(m.points,0)}</td><td>${esc(m.coverage || 'không ghi')}</td><td class="num">${fmt(m.avg,2)}</td><td class="num">${fmt(m.max,2)}</td></tr>`).join('')}</tbody></table>`;
}

function renderWebSectionHtml(web) {
  if (!web.present || !web.summary) {
    return renderPendingBanner('web', 'docs/evidence/booking-2000/web/summary.json');
  }
  const s = web.summary;
  const o = s.overall || {};
  const sp = s.sharedPlateau || {};
  const hp = s.healthProbes || {};
  const chartSvg = renderWebTimeseriesChart(web);

  const genRows = (web.generators || [])
    .map(
      (g) => `
      <tr>
        <td><code>${esc(g.genId)}</code></td>
        <td class="num">${fmt(g.distinctVus, 0)}</td>
        <td class="num">${fmt(g.requests, 0)}</td>
        <td class="num">${fmt(g.ok, 0)} / ${fmt(g.errors, 0)} / ${fmt(g.http429, 0)}</td>
        <td class="num">${fmt(g.peakInFlight, 0)}</td>
        <td class="num">${fmt(g.peakRps1s, 1)}</td>
      </tr>`,
    )
    .join('');

  return `
    <p class="meta-line">
      <strong>Phạm vi</strong> Chỉ gửi HTTP GET công khai tới các trang HTML (${esc((s.pages || []).join(', ') || '—')}) tại <code>${esc(s.targetOrigin)}</code>;
      <strong>không</strong> gọi API đặt chỗ/mua vé. Thời điểm hoàn tất: <strong>${esc(formatUtc7(s.generatedUtc))}</strong>.
    </p>
    <table>
      <thead>
        <tr>
          <th>Chỉ số Web phân tán (HTML-only)</th>
          <th class="num">Toàn đợt chạy</th>
          <th class="num">Khoảng duy trì phiên chung</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Số generator hoàn tất / Hủy sớm</td><td class="num">${fmt(s.generatorsCompleted, 0)} · ${s.aborted ? 'Có hủy sớm' : 'Không hủy'}</td><td class="num">Thời lượng: ${fmt(sp.duration_s, 1, ' s')}</td></tr>
        <tr><td>VUs mục tiêu / VUs hoạt động phân biệt</td><td class="num">${fmt(o.target_vus, 0)} / ${fmt(o.distinct_active_vus_total, 0)}</td><td class="num">${fmt(sp.distinct_active_vus_shared_plateau, 0)}</td></tr>
        <tr><td>Tổng yêu cầu / Thành công / Lỗi / HTTP 429</td><td class="num">${fmt(o.requests_total, 0)} / ${fmt(o.ok_total, 0)} / ${fmt(o.errors_total, 0)} / ${fmt(o.http_429_total, 0)}</td><td class="num">Không gán số yêu cầu theo cửa sổ chồng lấn</td></tr>
        <tr><td>Tỷ lệ lỗi (%) / Tổng đỉnh in-flight từng máy</td><td class="num">${fmt(o.error_rate_pct, 3, '%')} / ${fmt(o.peak_in_flight_combined, 0)}</td><td class="num">Health probes: ${fmt(hp.ok, 0)}/${fmt(hp.total, 0)} OK</td></tr>
        <tr><td>Độ trễ p50 / p95 / p99 (ms)</td><td class="num">${fmt(o.p50_ms, 1)} / ${fmt(o.p95_ms, 1)} / ${fmt(o.p99_ms, 1)}</td><td class="num">Chỉ dùng phân vị toàn đợt</td></tr>
      </tbody>
    </table>
    <p>Phân bố mã phản hồi <code>${esc(JSON.stringify(o.status_counts || {}))}</code>. Hai generator dùng IP nguồn AWS khác nhau, giới hạn 18 yêu cầu/giây mỗi generator và thời gian đọc 55–75 giây giữa các lượt. Có ${fmt(o.errors_total,0)} lỗi HTTP 502. Tổng đỉnh in-flight từng máy không biểu thị số yêu cầu đồng thời chính xác. Tải HTML không chứng minh khả năng xử lý API đặt vé.</p>
    <div class="chart-box">${chartSvg}</div>
    ${
      genRows
        ? `<h3>Chi tiết từng Generator ECS Fargate</h3>
           <table>
             <thead><tr><th>Generator</th><th class="num">VUs phân biệt</th><th class="num">Tổng req</th><th class="num">OK / Lỗi / 429</th><th class="num">Đỉnh in-flight</th><th class="num">Đỉnh RPS (1s)</th></tr></thead>
             <tbody>${genRows}</tbody>
           </table>`
        : ''
    }`;
}

function renderQueueSectionHtml(queue) {
  if (!queue.present || !queue.summary) {
    return renderPendingBanner('queue', 'docs/evidence/booking-2000/queue/summary.json');
  }
  const s = queue.summary;
  const oj = s.overallJoin || {};
  const lat = oj.latencyMs || {};
  const promo = s.promotion || {};
  const topo = s.topology || {};
  const th = s.throttlerOverride || {};
  const assertions = Array.isArray(s.assertions) ? s.assertions : [];
  const passedCount = assertions.filter((a) => a.passed).length;

  return `
    <p class="meta-line">
      <strong>Phạm vi</strong> Kiểm thử cục bộ cô lập bằng ${fmt(topo.workerCount, 0)} <code>worker_threads</code> Node.js với <strong>${fmt(topo.distinctUsers, 0)} tài khoản riêng biệt</strong> (DB session riêng biệt, không gọi AWS/production).
      Thời gian: <strong>${esc(formatUtc7(s.startedAtUtc))}</strong> → <strong>${esc(formatUtc7(s.completedAtUtc))}</strong> (${fmt(s.totalDurationMs, 0, ' ms')}).
    </p>
    <table>
      <thead><tr><th>Hạng mục hàng đợi phòng chờ (Waiting Room)</th><th class="num">Giá trị thực đo</th><th>Ghi chú kiểm chứng</th></tr></thead>
      <tbody>
        <tr><td>Tổng tài khoản tham gia / Sức chứa mở cửa</td><td class="num">${fmt(oj.totalUsers, 0)} / ${fmt(oj.admissionCapacity, 0)}</td><td>Đỉnh đồng thời đo được: ${fmt(oj.observedPeakGlobalConcurrency, 0)}</td></tr>
        <tr><td>Được vào ngay (Admitted) / Xếp hàng (Waiting)</td><td class="num">${fmt(oj.admittedDistinct, 0)} / ${fmt(oj.waitingDistinct, 0)}</td><td>Trùng lặp: ${fmt(oj.overlapCount, 0)} · Lỗi: ${fmt(oj.failedCount, 0)}</td></tr>
        <tr><td>Token hợp lệ (vào có token / chờ không token)</td><td class="num">${fmt(oj.admittedWithToken, 0)} / ${fmt(oj.waitingWithoutToken, 0)}</td><td>Redis active=${fmt(oj.redisActiveAfterJoin, 0)}, queue=${fmt(oj.redisQueueAfterJoin, 0)}</td></tr>
        <tr><td>Thông lượng &amp; Thời lượng pha Join</td><td class="num">${fmt(oj.throughputRps, 1, ' req/s')} (${fmt(oj.durationMs, 0, ' ms')})</td><td>DB sessions: ${fmt(oj.dbTotalSessionsAfterJoin, 0)} (admitted=${fmt(oj.dbAdmittedSessionsAfterJoin, 0)})</td></tr>
        <tr><td>Độ trễ Join p50 / p95 / p99 / max (ms)</td><td class="num">${fmt(lat.p50, 1)} / ${fmt(lat.p95, 1)} / ${fmt(lat.p99, 1)} / ${fmt(lat.max, 1)}</td><td>Min: ${fmt(lat.min, 1, ' ms')}</td></tr>
        <tr><td>Thăng hạng FIFO khi rời phòng (Promotion)</td><td class="num">${fmt(promo.promotedConfirmed, 0)} / ${fmt(promo.batchSize, 0)}</td><td>Rời thành công: ${fmt(promo.leavesSucceeded, 0)} · Xác nhận đã rời: ${fmt(promo.leaversConfirmedNotJoined, 0)}</td></tr>
        <tr><td>Kiểm tra bất biến (Assertions) &amp; Dọn Redis</td><td class="num">${fmt(passedCount, 0)} / ${fmt(assertions.length, 0)}</td><td>Khóa Redis còn lại: ${fmt(s.cleanup?.redisKeysRemaining, 0)}</td></tr>
      </tbody>
    </table>
    ${
      th.applied
        ? `<div class="callout callout-note"><strong>Lưu ý kỹ thuật (Throttler cục bộ)</strong> Trong môi trường <code>NODE_ENV=test</code> cục bộ, cả ${fmt(topo.workerCount, 0)} worker đều đi qua <code>127.0.0.1</code> nên <code>ThrottlerStorage.increment</code> được ghi đè tạm thời (${fmt(th.interceptedCalls, 0)} lượt) và khôi phục sau bài test; <strong>không</strong> thay đổi giới hạn tốc độ trên production.</div>`
        : ''
    }`;
}

function renderRoomSectionHtml(room) {
  if (!room.present || !room.summary) {
    return renderPendingBanner('room', 'docs/evidence/booking-2000/room/summary.json');
  }
  const s = room.summary;
  const o = s.totals || s.overall || {};
  const b = room.broadcast || {};
  const bHeld = b.seatHeld || null;
  const bRel = b.seatReleased || null;
  const td = s.teardown || {};
  const chartSvg = renderRoomStagesChart(room);

  const stageRows = (room.stages || [])
    .map(
      (st) => `
      <tr>
        <td><code>${esc(st.stage_name ?? st.stageName)}</code></td>
        <td class="num">${fmt(st.target_sockets ?? st.targetSockets, 0)}</td>
        <td class="num">${fmt(st.peak_connected ?? st.peakConnected, 0)} / ${fmt(st.peak_joined ?? st.peakJoined, 0)}</td>
        <td class="num">${fmt(st.stage_failure_rate_pct ?? st.stageFailureRatePct, 3, '%')}</td>
        <td class="num">${fmt(st.connect_p50_ms ?? st.connectP50Ms, 1)} / ${fmt(st.connect_p95_ms ?? st.connectP95Ms, 1)}</td>
        <td class="num">${fmt(st.join_ack_p50_ms ?? st.joinAckP50Ms, 1)} / ${fmt(st.join_ack_p95_ms ?? st.joinAckP95Ms, 1)}</td>
      </tr>`,
    )
    .join('');

  return `
    <p class="meta-line">
      <strong>Phạm vi</strong> Kiểm thử cục bộ đa luồng với <strong>${fmt(o.totalAttempted ?? s.targetSessions ?? 2000, 0)} tài khoản riêng biệt</strong> kết nối Socket.IO và tham gia phòng chọn ghế (<code>seat-room</code>).
      Trạng thái tổng thể: ${statusBadge(s.passed)}.
    </p>
    <table>
      <thead><tr><th>Chỉ số Socket.IO Seat Room (cục bộ 2.000 tài khoản)</th><th class="num">Giá trị thực đo</th><th>Ghi chú</th></tr></thead>
      <tbody>
        <tr><td>Đỉnh kết nối / Đỉnh đã vào phòng (Joined)</td><td class="num">${fmt(o.peakConnected, 0)} / ${fmt(o.peakJoined, 0)}</td><td>Tỷ lệ lỗi tổng: ${fmt(o.failureRatePct, 3, '%')}</td></tr>
        <tr><td>Lỗi kết nối / Lỗi join / Lỗi auth / Ngắt bất ngờ</td><td class="num">${fmt(o.connectErrors, 0)} / ${fmt(o.joinErrors, 0)} / ${fmt(o.authFailures, 0)} / ${fmt(o.unexpectedDisconnects, 0)}</td><td>Health checks: ${fmt((o.healthChecksTotal ?? 0) - (o.healthChecksFailed ?? 0), 0)}/${fmt(o.healthChecksTotal, 0)} OK</td></tr>
        <tr><td>Độ trễ Connect p50 / p95 / max (ms)</td><td class="num">${fmt(o.connectP50Ms, 1)} / ${fmt(o.connectP95Ms, 1)} / ${fmt(o.connectMaxMs, 1)}</td><td>Độ trễ bắt tay Socket.IO cục bộ</td></tr>
        <tr><td>Độ trễ Join ACK p50 / p95 / max (ms)</td><td class="num">${fmt(o.joinAckP50Ms, 1)} / ${fmt(o.joinAckP95Ms, 1)} / ${fmt(o.joinAckMaxMs, 1)}</td><td>Xác nhận tham gia phòng ghế</td></tr>
        <tr><td>Kiểm chứng phát sóng (Broadcast fan-out)</td><td class="num">${
          bHeld
            ? `Hold ${fmt(bHeld.receivedSeatHeldMembers, 0)}/${fmt(bHeld.expectedMembers, 0)} · Release ${fmt(bRel?.receivedSeatReleasedMembers, 0)}/${fmt(bRel?.expectedMembers, 0)}`
            : `${fmt(b.receivedCount ?? b.deliveredCount, 0)} / ${fmt(b.expectedCount ?? b.targetCount, 0)}`
        }</td><td>${
          bHeld
            ? `Hold p95=${fmt(bHeld.deliveryP95Ms, 1, ' ms')} · Release p95=${fmt(bRel?.deliveryP95Ms, 1, ' ms')} · Sai lệch=${fmt((bHeld.mismatchedPayloads ?? 0) + (bRel?.mismatchedPayloads ?? 0), 0)}`
            : `p95 phát sóng: ${fmt(b.latencyP95Ms ?? b.p95Ms, 1, ' ms')}`
        }</td></tr>
        <tr><td>Dọn dẹp sau kiểm thử (Teardown)</td><td class="num">${fmt(td.teardownMs, 0, ' ms')}</td><td>Kết nối còn lại: ${fmt(td.remainingConnected, 0)} · Socket trên server: ${fmt(td.serverSocketConnectionsAfterTeardown, 0)}</td></tr>
      </tbody>
    </table>
    <div class="chart-box">${chartSvg}</div>
    ${
      stageRows
        ? `<h3>Chi tiết từng bậc tăng tải (<code>room/stages.csv</code>)</h3>
           <table>
             <thead><tr><th>Bậc tải</th><th class="num">Mục tiêu</th><th class="num">Đỉnh Conn / Joined</th><th class="num">Tỷ lệ lỗi</th><th class="num">Connect p50/p95 (ms)</th><th class="num">Join ACK p50/p95 (ms)</th></tr></thead>
             <tbody>${stageRows}</tbody>
           </table>`
        : ''
    }`;
}

function renderRaceSectionHtml(race) {
  if (!race.present || !race.data) {
    return renderPendingBanner('race', 'docs/evidence/booking-2000/race/race-load-evidence.json');
  }
  const d = race.data;
  const env = d.environment || {};
  const s1 = d.scenarios?.singleSeatContention100 || null;
  const s2 = d.scenarios?.multiSeatConcurrentCheckout || null;
  const sum = d.summary || {};

  return `
    <p class="meta-line">
      <strong>Phạm vi &amp; Thanh toán giả lập</strong> Chạy cục bộ cô lập với <code>paymentProviderMode=${esc(env.paymentProviderMode || 'provider-override-mock')}</code>,
      <strong>${fmt(env.externalNetworkCalls, 0)} lời gọi mạng ra ngoài</strong> (không gọi PayOS thật).
      Hoàn tất: <strong>${esc(formatUtc7(d.suiteCompletedAtUtc))}</strong> · Assertions: <strong>${fmt(sum.passedAssertions, 0)}/${fmt(sum.totalAssertions, 0)}</strong> ${statusBadge(sum.allAssertionsPassed)}.
    </p>
    <div class="grid-2">
      <div class="panel">
        <h3>Kịch bản A — 100 tài khoản tranh 1 ghế</h3>
        ${
          s1
            ? `<ul class="compact-list">
                <li><strong>Tranh chấp giữ ghế</strong> ${fmt(s1.contenders, 0)} yêu cầu đồng thời · Trạng thái HTTP: <code>${esc(JSON.stringify(s1.holdStatusCounts))}</code></li>
                <li><strong>Độ trễ Hold</strong> p50=${fmt(s1.holdLatency?.p50Ms, 1)} ms · p95=${fmt(s1.holdLatency?.p95Ms, 1)} ms · max=${fmt(s1.holdLatency?.maxMs, 1)} ms</li>
                <li><strong>Thanh toán giả lập &amp; Webhook trùng lặp</strong> ${fmt(s1.checkout?.webhookConcurrentDeliveries, 0)} webhook song song + ${fmt(s1.checkout?.webhookSequentialReplays, 0)} replay · p95=${fmt(s1.checkout?.webhookConcurrentLatency?.p95Ms, 1)} ms</li>
                <li><strong>Bất biến CSDL</strong> Hold=${fmt(s1.dbInvariants?.seatHoldCount, 0)}, Order=<code>${esc(s1.dbInvariants?.orderStatus)}</code>, Payment=<code>${esc(s1.dbInvariants?.paymentStatus)}</code>, Ticket hợp lệ=<strong>${fmt(s1.dbInvariants?.validTicketCount, 0)}</strong> (chống bán trùng ghế &amp; chống phát hành vé trùng).</li>
              </ul>`
            : '<p>Chưa có dữ liệu kịch bản A.</p>'
        }
      </div>
      <div class="panel">
        <h3>Kịch bản B — ${s2 ? `${fmt(s2.userCount, 0)} người × ${fmt(s2.seatsPerUser, 0)} ghế` : 'Đặt nhiều ghế đồng thời'}</h3>
        ${
          s2
            ? `<ul class="compact-list">
                <li><strong>Quy mô</strong> ${fmt(s2.userCount, 0)} tài khoản, tổng ${fmt(s2.totalSeats, 0)} ghế riêng biệt thanh toán giả lập đồng thời.</li>
                <li><strong>Độ trễ Hold / Order / Payment (p95)</strong> ${fmt(s2.holdLatency?.p95Ms, 1)} / ${fmt(s2.orderLatency?.p95Ms, 1)} / ${fmt(s2.paymentCreateLatency?.p95Ms, 1)} ms</li>
                <li><strong>Webhook trùng lặp</strong> ${fmt(s2.webhookDeliveriesTotal, 0)} lượt (${fmt(s2.webhookDeliveriesPerPayment, 0)} lượt/giao dịch) · p95=${fmt(s2.webhookLatency?.p95Ms, 1)} ms</li>
                <li><strong>Bất biến CSDL</strong> Đơn đã thanh toán=<strong>${fmt(s2.dbInvariants?.paidOrderCount, 0)}</strong>, Ghế đã bán=<strong>${fmt(s2.dbInvariants?.soldSeatCount, 0)}</strong>, Vé duy nhất theo ghế=<strong>${fmt(s2.dbInvariants?.distinctTicketSeatCount, 0)}</strong>.</li>
              </ul>`
            : '<p>Chưa có dữ liệu kịch bản B.</p>'
        }
      </div>
    </div>`;
}

function renderScaleSectionHtml(scale) {
  if (!scale.present || !scale.summary) {
    return renderPendingBanner('scale', 'docs/evidence/booking-2000/scale/summary.json');
  }
  const s = scale.summary;
  const pol = s.scaling_policy || {};
  const obs = s.observed || {};
  const cln = s.cleanup || {};
  const chartSvg = renderScaleTimelineChart(scale);

  const actRows = (scale.activities || [])
    .slice(0, 8)
    .map(
      (a) => `
      <tr>
        <td>${esc(formatUtc7(a.startTime))}<br>Hoàn tất ${esc(formatUtc7(a.endTime))}</td>
        <td><code>${esc(a.statusCode)}</code></td>
        <td>${esc(a.description)}</td>
      </tr>`,
    )
    .join('');

  return `
    <p class="meta-line">
      <strong>Phạm vi đo</strong> Đây là <strong>thí nghiệm Auto Scaling dùng tải CPU tổng hợp (synthetic CPU scale lab)</strong> trên dịch vụ Fargate độc lập tạm thời <code>${esc(s.service_name)}</code>
      (0,25 vCPU / 512 MiB, không mở cổng, không nối CSDL), <strong>đo riêng CPU tổng hợp</strong>.
      Kết quả: <code>${esc(s.outcome)}</code> ${statusBadge(s.outcome === 'success_scale_out_and_in', 'SCALE OUT & IN ĐẠT', 'CHƯA ĐẠT ĐỦ CHU KỲ')}.
    </p>
    <table>
      <thead><tr><th>Thông số thí nghiệm AWS Auto Scaling</th><th class="num">Giá trị thực đo</th><th>Ghi chú</th></tr></thead>
      <tbody>
        <tr><td>Chính sách Target Tracking</td><td class="num">${fmt(pol.target_value, 1, '% CPU')}</td><td>min=${fmt(pol.min_capacity, 0)} · max=${fmt(pol.max_capacity, 0)} · cooldown out/in=${fmt(pol.scale_out_cooldown_s, 0)}s/${fmt(pol.scale_in_cooldown_s, 0)}s</td></tr>
        <tr><td>Đỉnh số Task (Desired / Running)</td><td class="num">${fmt(obs.max_desired, 0)} / ${fmt(obs.max_running, 0)}</td><td>${s.milestones?.scale_in_running_utc ? 'Đã ghi nhận giảm về 1 task' : 'Chỉ xác nhận các mốc có trong nhật ký'}</td></tr>
        <tr><td>CPU CloudWatch (Min / Max %)</td><td class="num">${fmt(obs.min_cw_cpu_avg, 2, '%')} / ${fmt(obs.max_cw_cpu_avg, 2, '%')}</td><td>Số điểm dữ liệu CW: ${fmt(obs.cw_datapoints_count, 0)} · Hoạt động scaling: ${fmt(obs.scaling_activities_count, 0)}</td></tr>
        <tr><td>Chi phí ước tính &amp; Dọn dẹp tài nguyên</td><td class="num">≤ $${fmt(s.estimated_cost_usd?.total_upper_bound, 4)}</td><td>Trạng thái dịch vụ sau dọn: <code>${esc(cln.verified_service_status || '—')}</code> · Target còn lại: ${fmt(cln.verified_remaining_targets, 0)}</td></tr>
      </tbody>
    </table>
    <p>ECS polling ghi nhận 2 task chạy lúc ${esc(formatUtc7(s.milestones?.scale_out_running_utc))} và giảm về 1 lúc ${esc(formatUtc7(s.milestones?.scale_in_running_utc))}. Tải CPU kết thúc lúc ${esc(formatUtc7(s.milestones?.burn_until_utc))}, trước khi task thứ hai chạy khoảng 2 phút 28 giây. Có độ trễ thu thập metric, đánh giá alarm và cấp task. Bài thử này chưa chứng minh task bổ sung đáp ứng kịp một đợt mua vé ngắn.</p>
    ${scale.finalStatus ? `<p>Lần kiểm tra cuối ${esc(formatUtc7(scale.finalStatus.checkedUtc))} trong <code>aws/final-status.json</code> xác nhận dịch vụ thí nghiệm INACTIVE, 0 task. Web chạy 2/2, API 2/2 và worker 1/1, không có task pending. Trạng thái DRAINING trong summary là snapshot dọn dẹp trước đó.</p>` : ''}
    <p>File <code>scale/confirmed-activities.json</code> là lần kiểm tra AWS muộn hơn, xác nhận cả hai hoạt động Successful. Snapshot <code>scaling-activities.json</code> cũ có thể còn hiển thị scale-in đang diễn ra. Chi phí là ước tính riêng thí nghiệm CPU, chưa gồm toàn bộ hạ tầng website.</p>
    <div class="chart-box">${chartSvg}</div>
    ${
      actRows
        ? `<h3>Nhật ký hoạt động Application Auto Scaling (UTC+7)</h3>
           <table>
             <thead><tr><th>Thời điểm (UTC+7)</th><th>Trạng thái</th><th>Mô tả hoạt động</th></tr></thead>
             <tbody>${actRows}</tbody>
           </table>`
        : ''
    }`;
}

function renderFunnelSectionHtml(funnel) {
  if (!funnel?.present) return renderPendingBanner('funnel', 'funnel/funnel-load-evidence.json');
  const d = funnel.data, w = d.workload || {}, r = d.reconciledCounts || {};
  const step = d.stages?.checkoutFunnel || {};
  const steps = [['Giữ ghế', step.holdLatency], ['Tạo đơn', step.orderLatency], ['Tạo thanh toán giả lập', step.paymentCreateLatency], ['Webhook có chữ ký giả lập', step.webhookLatency], ['Rời phòng chờ', step.leaveLatency]];
  return `<p>${esc(formatUtc7(d.suiteStartedAtUtc))} → ${esc(formatUtc7(d.suiteCompletedAtUtc))}. Môi trường local cô lập, PostgreSQL tmpfs và Redis riêng, thanh toán mock nội bộ. Giới hạn IP được ghi đè chỉ trong fixture test local.</p>
  <div class="callout"><strong>${fmt(w.completedPurchases,0)}/${fmt(w.totalUsers,0)} giao dịch giả lập hoàn tất</strong> qua ${fmt(w.totalWaves,0)} đợt, sức chứa phòng ${fmt(w.admissionCapacity,0)}, tối đa ${fmt(w.observedPeakConcurrency,0)} yêu cầu đang xử lý. Đây là bài xử lý theo hàng đợi và theo đợt. Số tài khoản tham gia không đồng nghĩa với số giao dịch được xử lý cùng một thời điểm.</div>
  <table><thead><tr><th>Bước</th><th>Số lượt</th><th>p50 ms</th><th>p95 ms</th><th>p99 ms</th></tr></thead><tbody>${steps.filter(([,v]) => v).map(([name,v])=>`<tr><td>${name}</td><td class="num">${fmt(v.count,0)}</td><td class="num">${fmt(v.p50Ms)}</td><td class="num">${fmt(v.p95Ms)}</td><td class="num">${fmt(v.p99Ms)}</td></tr>`).join('')}</tbody></table>
  <p>Đối soát CSDL ghi nhận ${fmt(r.paidOrdersDb,0)} đơn PAID, ${fmt(r.succeededPaymentsDb,0)} thanh toán SUCCEEDED, ${fmt(r.validTicketsDb,0)} vé VALID, ${fmt(r.distinctTicketSeatsDb,0)} ghế riêng biệt, ${fmt(r.oversellCount,0)} bán trùng. Redis còn ${fmt(r.redisActiveRemaining,0)} phiên được vào và ${fmt(r.redisQueueRemaining,0)} phiên chờ. ${fmt(d.summary?.passedAssertions,0)}/${fmt(d.summary?.totalAssertions,0)} kiểm tra đạt. Số lần gọi mạng ngoài là ${fmt(d.environment?.externalNetworkCalls,0)}.</p>
  <p class="meta-line">Chứng cứ <code>${esc(funnel.summaryPath)}</code>. Tổng thời gian ${fmt(d.totalDurationMs/1000,2)} giây.</p>`;
}

function renderMonitorSectionHtml(monitor) {
  if (!monitor.present || monitor.screenshots.length === 0) {
    return renderPendingBanner('monitor', 'docs/evidence/booking-2000/monitor/*.png');
  }

  const figs = monitor.screenshots
    .map(
      (img) => `
      <figure class="screenshot-card">
        <img src="${img.dataUri}" alt="${esc(img.caption)}" />
        <figcaption>
          <strong>${esc(img.caption)}</strong><br/>
          <span>Tệp chứng cứ: <code>${esc(img.relPath)}</code> · Chụp lúc: ${esc(formatUtc7(img.capturedAtUtc))} · Kích thước: ${fmtBytes(img.sizeBytes)}</span>
        </figcaption>
      </figure>`,
    )
    .join('');

  return `
    <p class="meta-line">
      Tổng cộng <strong>${monitor.screenshots.length} ảnh chụp thực tế</strong> từ Grafana (<code>booking-2000</code> dashboard), Prometheus cục bộ và CloudWatch AWS trong quá trình chạy các bài kiểm thử cô lập.
    </p>
    <div class="screenshots-grid">${figs}</div>`;
}

export function renderBookingReportHtml(bundle, { mode = 'auto' } = {}) {
  const isPreview = mode === 'preview' || !bundle.hasCompleteEvidence;
  const { aws, web, queue, room, race, funnel, scale, monitor } = bundle.categories;
  const localLatencySvg = renderLocalLatencyChart({ queue, room, race });

  const inventoryRows = bundle.allFiles
    .map(
      (f) => `
      <tr>
        <td><code>${esc(f.relPath)}</code></td>
        <td class="num">${fmtBytes(f.sizeBytes)}</td>
        <td>${esc(formatUtc7(f.mtimeIso))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<title>TICKFLOW — Báo cáo Kiểm thử Tải &amp; Đặt vé 2.000 Tài khoản (booking-2000)</title>
<style>
  @page { size: A4; margin: 16mm 14mm 17mm 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Noto Sans', 'DejaVu Sans', Arial, sans-serif;
    font-size: 9.5pt;
    line-height: 1.48;
    color: #0F172A;
    background: #FFFFFF;
  }
  h1, h2, h3 { color: #0F172A; margin: 0 0 6px 0; page-break-after: avoid; break-after: avoid; }
  h1 { font-size: 17pt; line-height: 1.25; letter-spacing: -0.01em; }
  h2 {
    font-size: 11.8pt;
    margin-top: 16px;
    padding-bottom: 4px;
    border-bottom: 1.5px solid #2563EB;
    color: #1E3A8A;
  }
  h3 { font-size: 10pt; margin-top: 10px; color: #1E293B; }
  p { margin: 0 0 8px 0; }
  code {
    font-family: 'Noto Sans Mono', 'DejaVu Sans Mono', monospace;
    font-size: 8.3pt;
    background: #F1F5F9;
    padding: 1px 4px;
    border-radius: 3px;
    color: #0F172A;
    word-break: break-all;
  }
  .hero {
    background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%);
    color: #FFFFFF;
    padding: 16px 18px;
    border-radius: 10px;
    margin-bottom: 12px;
    break-inside: avoid;
  }
  .hero h1 { color: #FFFFFF; margin-bottom: 4px; }
  .hero-sub { font-size: 9.5pt; color: #DBEAFE; margin-bottom: 8px; }
  .hero-meta { font-size: 8.4pt; color: #E2E8F0; display: flex; flex-wrap: wrap; gap: 12px; }
  .hero-meta code { background: rgba(255,255,255,0.14); color: #FFFFFF; }

  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 10px 0 12px 0;
    break-inside: avoid;
  }
  .kpi-card {
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 8px 10px;
    background: #F8FAFC;
  }
  .kpi-label { font-size: 7.8pt; text-transform: uppercase; letter-spacing: 0.03em; color: #475569; font-weight: 700; }
  .kpi-val { font-size: 12.5pt; font-weight: 800; color: #0F172A; margin: 2px 0; }
  .kpi-sub { font-size: 7.8pt; color: #64748B; }

  .callout {
    border-radius: 7px;
    padding: 9px 11px;
    margin: 8px 0 10px 0;
    font-size: 8.9pt;
    break-inside: avoid;
  }
  .callout-warn { background: #FEF2F2; border-left: 4px solid #DC2626; color: #7F1D1D; }
  .callout-note { background: #EFF6FF; border-left: 4px solid #2563EB; color: #1E3A8A; }
  .callout-pending { background: #FFFBEB; border-left: 4px solid #D97706; color: #78350F; }

  table {
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 10px 0;
    font-size: 8.4pt;
    table-layout: fixed;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td {
    border: 1px solid #CBD5E1;
    padding: 5px 6px;
    text-align: left;
    vertical-align: top;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  th { background: #F1F5F9; font-weight: 700; color: #1E293B; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }

  .badge {
    display: inline-block;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .badge-pass { background: #DCFCE7; color: #166534; }
  .badge-fail { background: #FEE2E2; color: #991B1B; }
  .badge-pending { background: #FEF3C7; color: #92400E; }

  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .panel { border: 1px solid #E2E8F0; border-radius: 8px; padding: 9px 10px; background: #F8FAFC; break-inside: avoid; }
  .compact-list { margin: 4px 0 0 0; padding-left: 16px; font-size: 8.5pt; }
  .compact-list li { margin-bottom: 4px; }
  .meta-line { font-size: 8.6pt; color: #334155; margin-bottom: 6px; }

  .chart-box { margin: 8px 0 10px 0; break-inside: avoid; page-break-inside: avoid; }
  .screenshots-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
  .screenshot-card {
    margin: 0;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 8px;
    background: #FFFFFF;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .screenshot-card img {
    display: block;
    width: 100%;
    max-height: 155mm;
    object-fit: contain;
    border-radius: 4px;
    border: 1px solid #E2E8F0;
  }
  .screenshot-card figcaption {
    margin-top: 6px;
    font-size: 8.1pt;
    color: #334155;
    line-height: 1.35;
  }
  .section-break { page-break-before: always; break-before: page; }
</style>
</head>
<body>
  <header class="hero">
    <h1>TICKFLOW — Báo cáo Kiểm thử Hiệu năng, Phòng chờ &amp; Tranh chấp Đặt vé (booking-2000)</h1>
    <div class="hero-sub">Tổng hợp chứng cứ thực tế đa tầng: Web phân tán HTML công khai · Cục bộ đa luồng 2.000 tài khoản (Queue, Socket.IO, Race/Mock Payment) · Thí nghiệm Auto Scaling tổng hợp AWS</div>
    <div class="hero-meta">
      <span>Thời điểm xuất: <strong>${esc(bundle.generatedAtUtc7)}</strong></span>
      <span>Khu vực AWS: <code>${esc(bundle.awsContext.region)}</code></span>
      <span>Tài khoản: <code>${esc(bundle.awsContext.accountMasked)}</code></span>
      <span>Chế độ: <strong>${isPreview ? 'XEM TRƯỚC (CHƯA ĐỦ CHỨNG CỨ)' : 'BẢN CHÍNH THỨC (DỮ LIỆU THỰC TẾ)'}</strong></span>
    </div>
  </header>

  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Web phân tán (HTML-only)</div>
      <div class="kpi-val">${web.present ? fmt(web.summary?.overall?.distinct_active_vus_total, 0, ' VUs') : 'Chờ dữ liệu'}</div>
      <div class="kpi-sub">${web.present ? `${fmt(web.summary?.overall?.requests_total, 0)} req · lỗi ${fmt(web.summary?.overall?.error_rate_pct, 2, '%')}` : 'docs/evidence/booking-2000/web/'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Hàng đợi cục bộ (Queue)</div>
      <div class="kpi-val">${queue.present ? fmt(queue.summary?.overallJoin?.totalUsers, 0, ' TK') : 'Chờ dữ liệu'}</div>
      <div class="kpi-sub">${queue.present ? `p95=${fmt(queue.summary?.overallJoin?.latencyMs?.p95, 1, ' ms')} · ${fmt(queue.summary?.overallJoin?.throughputRps, 0, ' req/s')}` : 'docs/evidence/booking-2000/queue/'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Phòng ghế Socket.IO cục bộ</div>
      <div class="kpi-val">${room.present ? fmt((room.summary?.totals || room.summary?.overall)?.peakJoined, 0, ' phiên') : 'Chờ dữ liệu'}</div>
      <div class="kpi-sub">${room.present ? `Join p95=${fmt((room.summary?.totals || room.summary?.overall)?.joinAckP95Ms, 1, ' ms')} · lỗi ${fmt((room.summary?.totals || room.summary?.overall)?.failureRatePct, 2, '%')}` : 'docs/evidence/booking-2000/room/'}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">AWS Synthetic Scale Lab</div>
      <div class="kpi-val">${scale.present ? `Đỉnh ${fmt(scale.summary?.observed?.max_running, 0)} task` : 'Chờ dữ liệu'}</div>
      <div class="kpi-sub">${scale.present ? `Max CPU=${fmt(scale.summary?.observed?.max_cw_cpu_avg, 1, '%')} · ${esc(scale.summary?.outcome)}` : 'docs/evidence/booking-2000/scale/'}</div>
    </div>
  </div>

  <div class="callout callout-warn">
    <strong>Tuyên bố rõ ràng về giới hạn năng lực mua vé (Purchase Capacity Statement)</strong>
    <strong>Giới hạn diễn giải kết quả.</strong> Các bài <code>queue</code>, <code>room</code>, <code>race</code> và <code>funnel</code> chạy trên PostgreSQL tmpfs và Redis local. Thanh toán trong <code>race</code> và <code>funnel</code> dùng mock nội bộ. Bài AWS công khai <code>web</code> đo tải HTML, còn <code>scale</code> đo một dịch vụ CPU tổng hợp riêng. Chưa xác nhận năng lực 2.000 giao dịch mua vé thật đồng thời trên AWS. Bài web có ghi nhận 1 HTTP 502, do đó chưa đạt tiêu chí không lỗi tuyệt đối.
  </div>

  <h2>1. Phân định phạm vi &amp; ranh giới kiểm thử</h2>
  <table>
    <thead>
      <tr>
        <th style="width:17%">Tầng kiểm thử</th>
        <th style="width:20%">Môi trường thực thi</th>
        <th style="width:31%">Nội dung được chứng minh</th>
        <th style="width:32%">Ranh giới không suy diễn sang Production</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Web phân tán (<code>web</code>)</strong></td>
        <td>Generator phân tán trên ECS Fargate → công khai HTTPS</td>
        <td>Khả năng chịu tải HTTP GET chỉ cho trang HTML công khai qua ALB/ECS Web.</td>
        <td>Không bao gồm API đăng nhập, hàng đợi, giữ ghế hay thanh toán trên production.</td>
      </tr>
      <tr>
        <td><strong>Queue &amp; Room cục bộ (<code>queue</code>, <code>room</code>)</strong></td>
        <td>Cục bộ đa luồng (<code>worker_threads</code>), 2.000 tài khoản riêng biệt, Postgres tmpfs &amp; Redis local</td>
        <td>Logic hàng đợi FIFO, cấp admission token, 2.000 kết nối Socket.IO vào phòng chọn ghế và fan-out broadcast.</td>
        <td>Độ trễ mạng loopback thấp hơn Internet; bài <code>queue</code> có ghi đè throttler theo IP cục bộ (<code>127.0.0.1</code>).</td>
      </tr>
      <tr>
        <td><strong>Tranh chấp &amp; Thanh toán giả lập (<code>race</code>)</strong></td>
        <td>Cục bộ cô lập + <code>provider-override-mock</code> (0 external calls)</td>
        <td>Bất biến chống bán trùng ghế (100→1 ghế), đặt nhiều ghế đồng thời (10×2 ghế), idempotency webhook gửi trùng.</td>
        <td>Không đo thông lượng/độ trễ cổng PayOS thật hoặc khóa ghi RDS <code>db.t4g.micro</code> trên AWS.</td>
      </tr>
      <tr>
        <td><strong>Mở rộng tự động AWS (<code>scale</code>)</strong></td>
        <td>Dịch vụ Fargate độc lập tạm thời (<code>tix-perf-*</code>), tải CPU tổng hợp</td>
        <td>Cơ chế ECS Application Auto Scaling (target tracking 55% CPU) mở rộng 1→2 và thu hẹp 2→1 có dọn dẹp sạch.</td>
        <td>Không chứng minh khả năng scale tự động của dịch vụ <code>api</code>/<code>web</code> dưới lưu lượng đặt vé production.</td>
      </tr>
    </tbody>
  </table>

  <h2>2. Hiện trạng hạ tầng AWS &amp; CloudWatch (<code>aws/</code>)</h2>
  ${renderAwsSectionHtml(aws)}

  <h2>3. Kiểm thử Web phân tán công khai — chỉ HTML (<code>web/</code>)</h2>
  ${renderWebSectionHtml(web)}

  <h2>4. Kiểm thử local đa luồng 2.000 tài khoản trong hàng đợi và phòng ghế (<code>queue/</code>, <code>room/</code>)</h2>
  <h3>4.1. Hàng đợi phòng chờ (<code>queue/</code>)</h3>
  ${renderQueueSectionHtml(queue)}
  <h3>4.2. Phòng chọn ghế thời gian thực Socket.IO (<code>room/</code>)</h3>
  ${renderRoomSectionHtml(room)}
  <div class="chart-box">${localLatencySvg}</div>

  <h2>5. Tranh chấp giữ ghế &amp; Thanh toán giả lập (<code>race/</code>)</h2>
  ${renderRaceSectionHtml(race)}

  <h3>5.1. Luồng mua vé giả lập 2.000 tài khoản theo đợt</h3>
  ${renderFunnelSectionHtml(funnel)}

  <h2>6. Thí nghiệm Auto Scaling dùng tải CPU tổng hợp AWS (<code>scale/</code>)</h2>
  ${renderScaleSectionHtml(scale)}

  <h2 class="section-break">7. Ảnh chụp giám sát thực tế Grafana &amp; Prometheus (<code>monitor/</code>)</h2>
  ${renderMonitorSectionHtml(monitor)}

  <h2>8. Hạn chế kỹ thuật &amp; Phạm vi diễn giải</h2>
  <ul class="compact-list">
    <li><strong>Giới hạn năng lực mua vé trên Production</strong> Chưa thực hiện kiểm thử mua vé đầu-cuối (end-to-end) với 2.000 người dùng thật trên AWS production để bảo toàn dữ liệu, tránh gọi PayOS thật và tránh cạn CPU credit của RDS <code>db.t4g.micro</code> Single-AZ.</li>
    <li><strong>Thanh toán giả lập (Mock Payment)</strong> Bài kiểm thử <code>race</code> và <code>funnel</code> dùng <code>provider-override-mock</code> nội bộ (0 cuộc gọi ra ngoài), nên chỉ xác nhận tính đúng đắn của giao dịch CSDL, khóa ghế và chống xử lý trùng webhook, không đo SLA bên thứ ba.</li>
    <li><strong>Khác biệt môi trường cục bộ vs đám mây</strong> Bài <code>queue</code> và <code>room</code> chạy trên cùng máy chủ qua loopback <code>127.0.0.1</code> với Postgres tmpfs, bài <code>queue</code> có ghi đè <code>ThrottlerStorage</code> trong <code>NODE_ENV=test</code> (không áp dụng cho production).</li>
    <li><strong>Tải CPU tổng hợp cho Auto Scaling</strong> Dịch vụ <code>tix-perf-*</code> tạo tải CPU nhân tạo để kiểm chứng chính sách target tracking 55% CPU và thời gian phản hồi CloudWatch/ECS; thời gian làm ấm kết nối CSDL/Redis của tác vụ <code>api</code> thực tế có thể khác.</li>
    <li><strong>Bảo mật chứng cứ</strong> Gói chứng cứ được kiểm tra theo các mẫu phát hiện khóa, token, thông tin tài khoản AWS và email. Nhật ký chỉ lưu số liệu tổng hợp và tài khoản AWS đã che.</li>
  </ul>

  <h2>9. Danh mục tệp chứng cứ thực tế (<code>docs/evidence/booking-2000/</code>)</h2>
  <p class="meta-line">Tổng số tệp chứng cứ phát hiện: <strong>${bundle.totalFiles}</strong> · Các thư mục có dữ liệu: <strong>${bundle.presentCategories.length}/${CATEGORIES.length}</strong> (${esc(bundle.presentCategories.join(', ') || 'chưa có')}).</p>
  <table>
    <thead><tr><th style="width:58%">Đường dẫn tương đối</th><th class="num" style="width:16%">Kích thước</th><th style="width:26%">Cập nhật (UTC+7)</th></tr></thead>
    <tbody>${inventoryRows || '<tr><td colspan="3">Chưa có tệp chứng cứ.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

export function renderBookingReportMarkdown(bundle, { mode = 'auto' } = {}) {
  const isPreview = mode === 'preview' || !bundle.hasCompleteEvidence;
  const { aws, web, queue, room, race, funnel, scale, monitor } = bundle.categories;
  const lines = [];

  lines.push('# TICKFLOW — Báo cáo Kiểm thử Hiệu năng, Phòng chờ & Tranh chấp Đặt vé (`booking-2000`)');
  lines.push('');
  lines.push(`- **Thời điểm xuất báo cáo** ${bundle.generatedAtUtc7}`);
  lines.push(`- **Khu vực / Tài khoản / Cụm AWS** \`${bundle.awsContext.region}\` / \`${bundle.awsContext.accountMasked}\` / \`${bundle.awsContext.cluster}\``);
  lines.push(`- **Trạng thái bản xuất** ${isPreview ? 'Xem trước (chưa đủ toàn bộ chứng cứ)' : 'Bản chính thức từ dữ liệu kiểm thử thực tế'}`);
  lines.push(`- **Tổng số tệp chứng cứ** ${bundle.totalFiles} tệp thuộc ${bundle.presentCategories.length}/${CATEGORIES.length} nhóm`);
  lines.push('');
  lines.push('> **Tuyên bố rõ ràng về giới hạn năng lực mua vé (Purchase Capacity Statement)**');
  lines.push('> Bộ chứng cứ này **không** khẳng định hạ tầng AWS production hiện tại (`api` 2×0,5 vCPU, RDS `db.t4g.micro` Single-AZ, PayOS thật) đáp ứng 2.000 giao dịch mua vé thật đồng thời. Các kịch bản 2.000 tài khoản (`queue`, `room`, `funnel`) và tranh chấp (`race`) chạy **cục bộ cô lập**. Thanh toán ở `race` và `funnel` dùng **mock payment** (`provider-override-mock`, 0 lời gọi mạng ngoài); bài chạy phân tán công khai trên AWS (`web`) **chỉ tải HTML công khai**; thí nghiệm mở rộng tự động AWS (`scale`) dùng **tải CPU tổng hợp nhân tạo** trên dịch vụ tách biệt `tix-perf-*`.');
  lines.push('');

  lines.push('> Bài web có 1 HTTP 502 trong 5.993 yêu cầu. Tiêu chí không lỗi tuyệt đối chưa đạt. Giới hạn IP của production vẫn được giữ nguyên.');
  lines.push('');
  lines.push('## 1. Phân định phạm vi & ranh giới kiểm thử');
  lines.push('');
  lines.push('| Tầng kiểm thử | Môi trường | Chứng minh được | Không suy diễn sang Production |');
  lines.push('| --- | --- | --- | --- |');
  lines.push('| Web phân tán (`web`) | ECS Fargate phân tán → HTTPS công khai | Chịu tải HTTP GET cho trang HTML công khai | Không gồm API đặt chỗ, giữ ghế, thanh toán |');
  lines.push('| Hàng đợi & Phòng ghế (`queue`, `room`) | Cục bộ đa luồng (`worker_threads`), 2.000 tài khoản riêng biệt | Logic FIFO, admission token, 2.000 phiên Socket.IO & broadcast | Độ trễ loopback cục bộ, `queue` có override throttler `NODE_ENV=test` |');
  lines.push('| Tranh chấp & Thanh toán giả lập (`race`) | Cục bộ cô lập + `provider-override-mock` (0 external calls) | Chống bán trùng ghế (100→1), 10×2 ghế, idempotency webhook | Không đo PayOS thật hoặc ghi đồng thời RDS `db.t4g.micro` |');
  lines.push('| Mua vé giả lập theo đợt (`funnel`) | PostgreSQL tmpfs và Redis local, mock payment | 2.000 khách qua phòng chờ sức chứa 100, tối đa 10 yêu cầu xử lý | Chưa đo mua vé đồng thời trên AWS |');
  lines.push('| Mở rộng tự động AWS (`scale`) | Dịch vụ Fargate độc lập `tix-perf-*`, tải CPU tổng hợp | ECS Target Tracking 55% CPU scale-out 1→2 & scale-in 2→1 | Không phải lưu lượng mua vé production |');
  lines.push('');

  // Section 2: AWS
  lines.push('## 2. Hiện trạng hạ tầng AWS & CloudWatch (`aws/`)');
  lines.push('');
  if (!aws.present) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/aws/`._');
  } else {
    const snap = aws.post || aws.baseline;
    lines.push(`- **Ảnh chụp nền** ${formatUtc7(aws.baseline?.capturedAtUtc)} ([${aws.baseline?.relPath}](${aws.baseline?.relPath}))`);
    if (aws.post) {
      lines.push(`- **Ảnh chụp sau chạy** ${formatUtc7(aws.post.capturedAtUtc)} ([${aws.post.relPath}](${aws.post.relPath}))`);
    }
    if (snap?.rds) {
      lines.push(`- **RDS** \`${snap.rds.id}\` (${snap.rds.engine}, \`${snap.rds.instanceClass}\`, MultiAZ=${snap.rds.multiAz ? 'Có' : 'Không'}, ${fmt(snap.rds.storageGib, 0, ' GiB')})`);
    }
    if (snap?.valkey) {
      lines.push(`- **ElastiCache Valkey** \`${snap.valkey.id}\` (\`${snap.valkey.nodeType}\`, MultiAZ=${snap.valkey.multiAz}, AutoFailover=${snap.valkey.autoFailover})`);
    }
    if (snap?.ecsServices?.length) {
      lines.push('');
      lines.push('| Dịch vụ ECS | Trạng thái | Task Definition | Desired / Running / Pending |');
      lines.push('| --- | --- | --- | ---: |');
      for (const s of snap.ecsServices) {
        lines.push(`| \`${s.name}\` | ${s.status} | \`${s.taskDef}\` | ${s.desired} / ${s.running} / ${s.pending} |`);
      }
    }
  }
  if (aws.post) lines.push('- Đối chiếu CloudWatch ghi nhận 1 ELB 502 trong phút 10:24 UTC+7 và 1 HTTP 502 phía client trong cùng khoảng. Không có target không khỏe. Năm task api/web/worker giữ nguyên, hai task dừng thuộc máy phát tải tạm, task bổ sung thuộc thí nghiệm scaling. Các chuỗi 5xx không có điểm dữ liệu được giữ trạng thái thiếu. Chưa xác định nguyên nhân gốc của lỗi 502.');
  lines.push('');

  // Section 3: Web
  lines.push('## 3. Kiểm thử Web phân tán công khai — chỉ HTML (`web/`)');
  lines.push('');
  if (!web.present || !web.summary) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/web/summary.json`._');
  } else {
    const s = web.summary;
    const o = s.overall || {};
    const sp = s.sharedPlateau || {};
    lines.push(`- **Chứng cứ** [${web.summaryPath}](${web.summaryPath}) · Hoàn tất: ${formatUtc7(s.generatedUtc)} · Nguồn đích: \`${s.targetOrigin}\``);
    lines.push(`- **Trang HTML công khai** ${(s.pages || []).map((p) => `\`${p}\``).join(', ') || '—'}`);
    lines.push(`- **Tổng quan** ${fmt(s.generatorsCompleted, 0)} generators · ${fmt(o.distinct_active_vus_total, 0)}/${fmt(o.target_vus, 0)} VUs · ${fmt(o.requests_total, 0)} req (${fmt(o.ok_total, 0)} OK, ${fmt(o.errors_total, 0)} lỗi, ${fmt(o.http_429_total, 0)} HTTP 429, tỷ lệ lỗi ${fmt(o.error_rate_pct, 3, '%')})`);
    lines.push(`- **Độ trễ toàn đợt (p50 / p95 / p99)** ${fmt(o.p50_ms, 1)} / ${fmt(o.p95_ms, 1)} / ${fmt(o.p99_ms, 1)} ms · Tổng các đỉnh in-flight từng máy: ${fmt(o.peak_in_flight_combined, 0)} (không phải số yêu cầu đồng thời đo cùng thời điểm)`);
    lines.push(`- **Khoảng chồng lấn hai máy phát tải** ${fmt(sp.duration_s, 2, ' s')}, ${fmt(sp.distinct_active_vus_shared_plateau, 0)} phiên hoạt động phân biệt. Không dùng số request/phân vị trong cửa sổ chồng lấn vì chuỗi 5 giây ghép các cửa sổ riêng của từng máy.`);
  }
  lines.push('');

  // Section 4: Queue
  lines.push('## 4. Hàng đợi phòng chờ cục bộ 2.000 tài khoản (`queue/`)');
  lines.push('');
  if (!queue.present || !queue.summary) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/queue/summary.json`._');
  } else {
    const s = queue.summary;
    const oj = s.overallJoin || {};
    const lat = oj.latencyMs || {};
    const promo = s.promotion || {};
    const assertions = Array.isArray(s.assertions) ? s.assertions : [];
    const passedCount = assertions.filter((a) => a.passed).length;
    lines.push(`- **Chứng cứ** [${queue.summaryPath}](${queue.summaryPath}) · Thời gian: ${formatUtc7(s.startedAtUtc)} → ${formatUtc7(s.completedAtUtc)}`);
    lines.push(`- **Kết quả Join** ${fmt(oj.totalUsers, 0)} tài khoản riêng biệt · Admitted=${fmt(oj.admittedDistinct, 0)} · Waiting=${fmt(oj.waitingDistinct, 0)} · Lỗi=${fmt(oj.failedCount, 0)} · Trùng=${fmt(oj.overlapCount, 0)}`);
    lines.push(`- **Thông lượng & Độ trễ** ${fmt(oj.throughputRps, 1, ' req/s')} · p50=${fmt(lat.p50, 1)} ms · p95=${fmt(lat.p95, 1)} ms · p99=${fmt(lat.p99, 1)} ms · max=${fmt(lat.max, 1)} ms`);
    lines.push(`- **Promotion FIFO** ${fmt(promo.promotedConfirmed, 0)}/${fmt(promo.batchSize, 0)} thăng hạng thành công · Assertions: ${passedCount}/${assertions.length} đạt · Khóa Redis còn lại: ${fmt(s.cleanup?.redisKeysRemaining, 0)}`);
    if (s.throttlerOverride?.applied) {
      lines.push(`- **Lưu ý throttler cục bộ** Ghi đè \`ThrottlerStorage.increment\` trong \`NODE_ENV=test\` (${fmt(s.throttlerOverride.interceptedCalls, 0)} lượt) do 4 worker dùng chung loopback \`127.0.0.1\`; không thay đổi giới hạn production.`);
    }
  }
  lines.push('');

  // Section 5: Room
  lines.push('## 5. Phòng chọn ghế Socket.IO cục bộ 2.000 tài khoản (`room/`)');
  lines.push('');
  if (!room.present || !room.summary) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/room/summary.json`._');
  } else {
    const o = room.summary.totals || room.summary.overall || {};
    const b = room.broadcast || {};
    const bHeld = b.seatHeld || null;
    const bRel = b.seatReleased || null;
    lines.push(`- **Chứng cứ** [${room.summaryPath}](${room.summaryPath}) · Trạng thái: ${room.summary.passed ? 'ĐẠT' : 'CẦN XEM XÉT'}`);
    lines.push(`- **Kết nối & Vào phòng** Đỉnh kết nối=${fmt(o.peakConnected, 0)} · Đỉnh đã vào phòng=${fmt(o.peakJoined, 0)} · Tỷ lệ lỗi=${fmt(o.failureRatePct, 3, '%')}`);
    lines.push(`- **Độ trễ Connect (p50/p95/max)** ${fmt(o.connectP50Ms, 1)} / ${fmt(o.connectP95Ms, 1)} / ${fmt(o.connectMaxMs, 1)} ms`);
    lines.push(`- **Độ trễ Join ACK (p50/p95/max)** ${fmt(o.joinAckP50Ms, 1)} / ${fmt(o.joinAckP95Ms, 1)} / ${fmt(o.joinAckMaxMs, 1)} ms`);
    if (bHeld) {
      lines.push(`- **Broadcast fan-out** Hold ${fmt(bHeld.receivedSeatHeldMembers, 0)}/${fmt(bHeld.expectedMembers, 0)} (p95=${fmt(bHeld.deliveryP95Ms, 1, ' ms')}) · Release ${fmt(bRel?.receivedSeatReleasedMembers, 0)}/${fmt(bRel?.expectedMembers, 0)} (p95=${fmt(bRel?.deliveryP95Ms, 1, ' ms')}) · Sai lệch=0`);
    } else {
      lines.push(`- **Broadcast fan-out** ${fmt(b.receivedCount ?? b.deliveredCount, 0)}/${fmt(b.expectedCount ?? b.targetCount, 0)} · p95=${fmt(b.latencyP95Ms ?? b.p95Ms, 1, ' ms')}`);
    }
  }
  lines.push('');

  // Section 6: Race
  lines.push('## 6. Tranh chấp giữ ghế & Thanh toán giả lập (`race/`)');
  lines.push('');
  if (!race.present || !race.data) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/race/race-load-evidence.json`._');
  } else {
    const d = race.data;
    const s1 = d.scenarios?.singleSeatContention100;
    const s2 = d.scenarios?.multiSeatConcurrentCheckout;
    lines.push(`- **Chứng cứ** [${race.summaryPath}](${race.summaryPath}) · Hoàn tất: ${formatUtc7(d.suiteCompletedAtUtc)} · Chế độ thanh toán: \`${d.environment?.paymentProviderMode || 'provider-override-mock'}\` (${fmt(d.environment?.externalNetworkCalls, 0)} external calls)`);
    lines.push(`- **Assertions** ${fmt(d.summary?.passedAssertions, 0)}/${fmt(d.summary?.totalAssertions, 0)} đạt`);
    if (s1) {
      lines.push(`- **100 tài khoản tranh 1 ghế** Hold p50/p95/max = ${fmt(s1.holdLatency?.p50Ms, 1)}/${fmt(s1.holdLatency?.p95Ms, 1)}/${fmt(s1.holdLatency?.maxMs, 1)} ms · Hold counts=\`${JSON.stringify(s1.holdStatusCounts)}\` · Vé hợp lệ=${fmt(s1.dbInvariants?.validTicketCount, 0)} · Webhook song song=${fmt(s1.checkout?.webhookConcurrentDeliveries, 0)} + replay=${fmt(s1.checkout?.webhookSequentialReplays, 0)}`);
    }
    if (s2) {
      lines.push(`- **${fmt(s2.userCount, 0)} người × ${fmt(s2.seatsPerUser, 0)} ghế đồng thời** Đơn đã thanh toán=${fmt(s2.dbInvariants?.paidOrderCount, 0)} · Ghế đã bán=${fmt(s2.dbInvariants?.soldSeatCount, 0)} · Vé duy nhất=${fmt(s2.dbInvariants?.distinctTicketSeatCount, 0)} · Hold/Order/Payment/Webhook p95 = ${fmt(s2.holdLatency?.p95Ms, 1)}/${fmt(s2.orderLatency?.p95Ms, 1)}/${fmt(s2.paymentCreateLatency?.p95Ms, 1)}/${fmt(s2.webhookLatency?.p95Ms, 1)} ms`);
    }
  }
  lines.push('');

  lines.push('### 6.1. Luồng mua vé giả lập 2.000 tài khoản theo đợt');
  if (funnel?.present) {
    const d = funnel.data, w = d.workload || {}, r = d.reconciledCounts || {};
    lines.push(`- Hoàn tất **${fmt(w.completedPurchases,0)}/${fmt(w.totalUsers,0)} giao dịch giả lập**, ${fmt(w.totalWaves,0)} đợt, sức chứa phòng ${fmt(w.admissionCapacity,0)}, đỉnh ${fmt(w.observedPeakConcurrency,0)} yêu cầu xử lý cùng lúc.`);
    lines.push(`- Thời gian ${formatUtc7(d.suiteStartedAtUtc)} → ${formatUtc7(d.suiteCompletedAtUtc)} (${fmt(d.totalDurationMs/1000,2)} giây). PostgreSQL tmpfs, Redis local, mock nội bộ, ${fmt(d.environment?.externalNetworkCalls,0)} lời gọi mạng ngoài, ngoại lệ giới hạn IP chỉ trong fixture local.`);
    lines.push(`- Đối soát ${fmt(r.paidOrdersDb,0)} đơn PAID, ${fmt(r.validTicketsDb,0)} vé VALID, ${fmt(r.distinctTicketSeatsDb,0)} ghế riêng biệt, bán trùng ${fmt(r.oversellCount,0)}. Assertions ${fmt(d.summary?.passedAssertions,0)}/${fmt(d.summary?.totalAssertions,0)} đạt.`);
    lines.push(`- [Dữ liệu gốc](${funnel.summaryPath}) · [Chi tiết từng bước](funnel/funnel-load-evidence.md)`);
    lines.push('- Kết quả xác nhận khả năng xử lý theo đợt trong môi trường local. Chưa đo 2.000 giao dịch mua vé thật cùng xử lý trên AWS.');
  }
  lines.push('');

  // Section 7: Scale
  lines.push('## 7. Thí nghiệm Auto Scaling dùng tải CPU tổng hợp AWS (`scale/`)');
  lines.push('');
  if (!scale.present || !scale.summary) {
    lines.push('_Chưa thu thập dữ liệu thực tế tại `docs/evidence/booking-2000/scale/summary.json`._');
  } else {
    const s = scale.summary;
    const obs = s.observed || {};
    lines.push(`- **Chứng cứ** [${scale.summaryPath}](${scale.summaryPath}) · Dịch vụ tạm: \`${s.service_name}\` · Kết quả: \`${s.outcome}\``);
    lines.push(`- **Quan sát** Task chạy tối đa=${fmt(obs.max_running, 0)} (Desired max=${fmt(obs.max_desired, 0)}) · CPU CloudWatch Min/Max = ${fmt(obs.min_cw_cpu_avg, 2, '%')} / ${fmt(obs.max_cw_cpu_avg, 2, '%')} · Hoạt động scaling=${fmt(obs.scaling_activities_count, 0)}`);
    lines.push(`- **Chi phí & Dọn dẹp** ≤ $${fmt(s.estimated_cost_usd?.total_upper_bound, 4)} · Trạng thái dịch vụ sau dọn=\`${s.cleanup?.verified_service_status || '—'}\` · Target còn lại=${fmt(s.cleanup?.verified_remaining_targets, 0)}`);
    lines.push(`- ECS polling ghi nhận 2 task chạy lúc ${formatUtc7(s.milestones?.scale_out_running_utc)}, giảm về 1 lúc ${formatUtc7(s.milestones?.scale_in_running_utc)}. Tải CPU kết thúc lúc ${formatUtc7(s.milestones?.burn_until_utc)}, trước task thứ hai khoảng 2 phút 28 giây. Có độ trễ metric, alarm và cấp task. Chưa chứng minh khả năng đáp ứng kịp một đợt mua vé ngắn.`);
    if (scale.finalStatus) lines.push(`- [Kiểm tra cuối](aws/final-status.json) lúc ${formatUtc7(scale.finalStatus.checkedUtc)} xác nhận dịch vụ thử INACTIVE với 0 task. Web 2/2, API 2/2, worker 1/1, không có task pending. DRAINING trong summary là snapshot trước đó.`);
    lines.push('- [Xác nhận hoạt động muộn hơn](scale/confirmed-activities.json) chứng minh cả scale-out và scale-in Successful. Snapshot scaling-activities.json cũ có thể còn ghi scale-in đang diễn ra. Chi phí chỉ là ước tính riêng thí nghiệm CPU.');
    for (const a of scale.activities || []) lines.push(`- Hoạt động bắt đầu ${formatUtc7(a.startTime)}, hoàn tất ${formatUtc7(a.endTime)}, trạng thái ${a.statusCode}. ${a.description}`);

  }
  lines.push('');

  // Section 8: Monitor PNGs
  lines.push('## 8. Ảnh chụp giám sát thực tế Grafana & Prometheus (`monitor/`)');
  lines.push('');
  if (!monitor.present || monitor.screenshots.length === 0) {
    lines.push('_Chưa thu thập ảnh chụp PNG thực tế tại `docs/evidence/booking-2000/monitor/`._');
  } else {
    for (const img of monitor.screenshots) {
      lines.push(`### ${img.caption}`);
      lines.push(`- Tệp: [${img.relPath}](${img.relPath}) · Chụp lúc: ${formatUtc7(img.capturedAtUtc)} · Kích thước: ${fmtBytes(img.sizeBytes)}`);
      lines.push('');
      lines.push(`![${img.caption}](${img.relPath})`);
      lines.push('');
    }
  }

  // Section 9: Limitations & Inventory
  lines.push('## 9. Hạn chế kỹ thuật & Danh mục chứng cứ');
  lines.push('');
  lines.push('- Không khẳng định năng lực xử lý 2.000 giao dịch mua vé thật đồng thời trên AWS production (RDS `db.t4g.micro` Single-AZ & cổng PayOS thật chưa được kiểm thử tải ghi đồng thời).');
  lines.push('- Thanh toán trong `race/` và `funnel/` là giả lập cục bộ (`provider-override-mock`, 0 external calls), `queue/` và `room/` chạy cục bộ trên loopback `127.0.0.1`, `scale/` là tải CPU tổng hợp nhân tạo.');
  lines.push('- Gói chứng cứ được quét theo mẫu nhạy cảm và chỉ lưu số liệu tổng hợp, tài khoản AWS đã che.');
  lines.push('');
  lines.push('| Tệp chứng cứ | Kích thước | Cập nhật (UTC+7) |');
  lines.push('| --- | ---: | --- |');
  for (const f of bundle.allFiles) {
    lines.push(`| [${f.relPath}](${f.relPath}) | ${fmtBytes(f.sizeBytes)} | ${formatUtc7(f.mtimeIso)} |`);
  }
  lines.push('');

  return sanitizeText(lines.join('\n'));
}
