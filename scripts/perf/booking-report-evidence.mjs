import fs from 'node:fs/promises';
import path from 'node:path';

export const CATEGORIES = ['aws', 'web', 'queue', 'room', 'race', 'funnel', 'scale', 'monitor'];

export const CATEGORY_LABELS = {
  aws: 'Hạ tầng AWS & CloudWatch (aws)',
  web: 'Web phân tán công khai — chỉ HTML (web)',
  queue: 'Hàng đợi phòng chờ cục bộ 2.000 tài khoản (queue)',
  room: 'Phòng chọn ghế Socket.IO cục bộ 2.000 tài khoản (room)',
  race: 'Tranh chấp đặt ghế & thanh toán giả lập (race)',
  funnel: 'Mua vé giả lập 2.000 tài khoản theo đợt (funnel)',
  scale: 'Thí nghiệm mở rộng tự động tổng hợp AWS (scale)',
  monitor: 'Giám sát Grafana & Prometheus (monitor)',
};

const ALLOWED_EXTS = new Set(['.json', '.csv', '.md', '.png', '.jpg', '.jpeg', '.webp']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/**
 * Format ISO/epoch timestamp into UTC+7 (Asia/Ho_Chi_Minh) human-readable string.
 */
export function formatUtc7(input) {
  if (!input) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = shifted.getUTCFullYear();
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss} UTC+7`;
}

export function formatUtc7TimeOnly(input) {
  if (!input) return '—';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '—';
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mi}:${ss}`;
}

/**
 * Redact secrets, PII, 12-digit AWS account IDs, ARNs, emails, and local paths.
 */
export function sanitizeText(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Mask 12-digit AWS account IDs inside ARNs or ECR URLs or standalone
  s = s.replace(/(arn:aws:[a-z0-9-]+:[a-z0-9-]*:)(\d{8})(\d{4})(:)/gi, '$1********$3$4');
  s = s.replace(/\b(\d{8})(\d{4})(\.dkr\.ecr\.)/g, '********$2$3');
  s = s.replace(/\b(\d{8})(4773)\b/g, '********$2');
  // JWT / Bearer / Connection strings / Emails / Local paths
  s = s.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED]');
  s = s.replace(/\b(?:postgres(?:ql)?|rediss?|mysql|mongodb):\/\/[^/\s:@]+:[^@\s]+@/gi, '[REDACTED_DB_URI]@');
  s = s.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
  s = s.replace(/(?:\/home\/[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+|\/dev\/shm\/[A-Za-z0-9._-]+|\/root\/[A-Za-z0-9._-]+)(?:\/[^\s"',;)]*)?/g, '[LOCAL_PATH]');
  return s;
}

export function maskAccountId(raw) {
  if (!raw) return '********4773';
  const s = String(raw).trim();
  if (/^\*+\d{4}$/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 4) return `********${digits.slice(-4)}`;
  return '********';
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function readJsonSafe(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readTextSafe(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
}

export function parseCsv(text) {
  if (!text) return [];
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = cols[j] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function walkDir(dir, baseDir) {
  const entries = [];
  let dirents;
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return entries;
  }
  dirents.sort((a, b) => a.name.localeCompare(b.name));
  for (const d of dirents) {
    if (d.name.startsWith('.') || d.name === '__pycache__') continue;
    const full = path.join(dir, d.name);
    if (d.isDirectory()) {
      entries.push(...(await walkDir(full, baseDir)));
    } else if (d.isFile()) {
      const ext = path.extname(d.name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) continue;
      const stat = await fs.stat(full);
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      entries.push({
        name: d.name,
        ext,
        relPath: rel,
        fullPath: full,
        sizeBytes: stat.size,
        mtimeIso: stat.mtime.toISOString(),
      });
    }
  }
  return entries;
}

function parseAwsSnapshot(data, relPath) {
  if (!data || typeof data !== 'object') return null;
  const original = data;
  data = { ...data, ecs: data.ecsSnapshot || data.ecs, alb: data.albSnapshot || data.alb, autoscaling: data.autoscalingSnapshot || data.autoscaling, rds: data.rdsSnapshot || data.rds, valkey: data.valkeySnapshot || data.valkey };
  const meta = original.meta || original;
  const ecsServices = Array.isArray(data.ecs?.services)
    ? data.ecs.services.map((s) => ({
        name: sanitizeText(s.serviceName || s.name || ''),
        status: sanitizeText(s.status || ''),
        launchType: sanitizeText(s.launchType || 'FARGATE'),
        taskDef: sanitizeText(
          typeof s.taskDefinition === 'string'
            ? s.taskDefinition.split('/').pop()
            : s.taskDef || '',
        ),
        desired: toNum(s.desiredCount ?? s.desired) ?? 0,
        running: toNum(s.runningCount ?? s.running) ?? 0,
        pending: toNum(s.pendingCount ?? s.pending) ?? 0,
      }))
    : [];

  const targetGroups = Array.isArray(data.alb?.targetGroups)
    ? data.alb.targetGroups.map((tg) => ({
        name: sanitizeText(tg.targetGroupName || tg.name || ''),
        port: toNum(tg.port),
        healthCheckPath: sanitizeText(tg.healthCheckPath || ''),
        healthyCount: toNum(tg.healthyCount ?? tg.targetCountsByState?.healthy ?? tg.healthSummary?.healthy) ?? 0,
        unhealthyCount: toNum(tg.unhealthyCount ?? tg.targetCountsByState?.unhealthy ?? tg.healthSummary?.unhealthy) ?? 0,
        totalTargets: toNum(tg.totalTargets ?? tg.targets?.length) ?? 0,
      }))
    : [];

  const scalingTargets = Array.isArray(data.autoscaling?.scalableTargets)
    ? data.autoscaling.scalableTargets.map((t) => ({
        resourceId: sanitizeText(t.ResourceId || t.resourceId || ''),
        min: toNum(t.MinCapacity ?? t.minCapacity ?? t.min),
        max: toNum(t.MaxCapacity ?? t.maxCapacity ?? t.max),
      }))
    : [];

  const rds = data.rds?.instance || data.rds || null;
  const rdsSummary = rds
    ? {
        id: sanitizeText(rds.DBInstanceIdentifier || rds.dbInstanceIdentifier || rds.id || 'tixflow72'),
        engine: sanitizeText(
          `${rds.Engine || rds.engine || 'postgres'} ${rds.EngineVersion || rds.engineVersion || ''}`.trim(),
        ),
        instanceClass: sanitizeText(rds.DBInstanceClass || rds.dbInstanceClass || rds.class || ''),
        status: sanitizeText(rds.DBInstanceStatus || rds.status || ''),
        multiAz: Boolean(rds.MultiAZ ?? rds.multiAZ),
        az: sanitizeText(rds.AvailabilityZone || rds.availabilityZone || ''),
        storageGib: toNum(rds.AllocatedStorage ?? rds.allocatedStorageGiB),
      }
    : null;

  const valkeyGroup = data.elasticache?.replicationGroup || data.valkey || null;
  const valkeySummary = valkeyGroup
    ? {
        id: sanitizeText(valkeyGroup.ReplicationGroupId || valkeyGroup.replicationGroupId || valkeyGroup.id || 'tixflow72'),
        status: sanitizeText(valkeyGroup.Status || valkeyGroup.status || ''),
        nodeType: sanitizeText(valkeyGroup.CacheNodeType || valkeyGroup.cacheNodeType || valkeyGroup.nodeType || ''),
        multiAz: sanitizeText(valkeyGroup.MultiAZ || valkeyGroup.multiAZ || ''),
        autoFailover: sanitizeText(valkeyGroup.AutomaticFailover || valkeyGroup.automaticFailover || ''),
        memberCount: Array.isArray(valkeyGroup.MemberClusters || valkeyGroup.memberClusters)
          ? (valkeyGroup.MemberClusters || valkeyGroup.memberClusters).length
          : toNum(valkeyGroup.memberCount),
      }
    : null;

  // CloudWatch metrics map/list
  const cwMetrics = [];
  const rawMetrics = data.cloudwatch?.metrics || data.metrics60s || data.metrics || null;
  if (Array.isArray(rawMetrics)) {
    for (const m of rawMetrics) {
      cwMetrics.push({
        label: sanitizeText(m.label || m.name || m.id || ''),
        points: toNum(m.points ?? m.count ?? m.values?.length) ?? 0,
        min: toNum(m.min),
        avg: toNum(m.avg),
        max: toNum(m.max),
        sum: toNum(m.sum),
        latest: toNum(m.latest),
      });
    }
  } else if (rawMetrics && typeof rawMetrics === 'object') {
    for (const [k, m] of Object.entries(rawMetrics)) {
      if (!m || typeof m !== 'object') continue;
      cwMetrics.push({
        label: sanitizeText(m.label || k),
        points: toNum(m.summary?.count ?? m.points ?? m.count ?? m.datapoints?.length) ?? 0,
        coverage: m.coverage?.status || null,
        min: toNum(m.summary?.min ?? m.min),
        avg: toNum(m.summary?.avg ?? m.avg),
        max: toNum(m.summary?.max ?? m.max),
        sum: toNum(m.summary?.sum ?? m.sum),
        latest: toNum(m.summary?.latest ?? m.latest),
      });
    }
  }

  return {
    relPath,
    capturedAtUtc: meta.capturedAtUtc || meta.collectedAtUtc || meta.captured_at_utc || meta.timestamp || null,
    region: sanitizeText(meta.region || meta.awsRegion || 'ap-southeast-1'),
    accountMasked: maskAccountId(meta.accountId || meta.account || meta.accountMasked || '4773'),
    cluster: sanitizeText(data.ecs?.clusterName || meta.cluster || 'tixflow72'),
    ecsServices,
    targetGroups,
    scalingTargets,
    rds: rdsSummary,
    valkey: valkeySummary,
    cwMetrics,
    window: original.windowUtc || original.metricWindowUtc || null,
    taskDiff: original.ecsTaskDiff || null,
    stoppedTasks: original.stoppedTasksInWindow || [],
  };
}

function parseAwsBaselineMd(mdText, relPath) {
  if (!mdText) return null;
  const pick = (re) => {
    const m = mdText.match(re);
    return m ? sanitizeText(m[1].trim()) : null;
  };
  return {
    relPath,
    capturedAtUtc: pick(/Captured At \(UTC\):\*\*\s*`([^`]+)`/i),
    region: pick(/Profile \/ Region \/ Account:\*\*\s*`[^`]+`\s*\/\s*`([^`]+)`/i) || 'ap-southeast-1',
    accountMasked: maskAccountId(
      pick(/Profile \/ Region \/ Account:\*\*\s*`[^`]+`\s*\/\s*`[^`]+`\s*\/\s*`([^`]+)`/i) || '4773',
    ),
  };
}

async function loadAwsCategory(evidenceDir, files) {
  const jsonFiles = files.filter((f) => f.ext === '.json');
  const mdFiles = files.filter((f) => f.ext === '.md');
  let baseline = null;
  let post = null;

  for (const f of jsonFiles) {
    const data = await readJsonSafe(f.fullPath);
    if (!data) continue;
    const parsed = parseAwsSnapshot(data, f.relPath);
    if (!parsed) continue;
    const lower = f.name.toLowerCase();
    if (lower.includes('baseline')) baseline = parsed;
    else if (
      lower.includes('post') ||
      lower.includes('after') ||
      lower.includes('final') ||
      lower.includes('window') ||
      lower.includes('recovery')
    ) {
      post = parsed;
    } else if (!baseline) {
      baseline = parsed;
    }
  }

  if (!baseline) {
    for (const f of mdFiles) {
      if (f.name.toLowerCase().includes('baseline')) {
        const text = await readTextSafe(f.fullPath);
        baseline = parseAwsBaselineMd(text, f.relPath);
      }
    }
  }

  return {
    present: Boolean(baseline || post || files.length > 0),
    files,
    baseline,
    post,
  };
}

async function loadWebCategory(evidenceDir, files) {
  const summaryFile = files.find((f) => f.name === 'summary.json');
  const tsJsonFile = files.find((f) => f.name === 'timeseries_5s.json');
  const tsCsvFile = files.find((f) => f.name === 'timeseries_5s.csv');
  const healthFile = files.find((f) => f.name === 'health_probes.json');
  const genFiles = files.filter((f) => f.relPath.includes('/generators/') && f.ext === '.json');

  const summary = summaryFile ? await readJsonSafe(summaryFile.fullPath) : null;
  let timeseries = tsJsonFile ? await readJsonSafe(tsJsonFile.fullPath) : null;
  if (!Array.isArray(timeseries) && tsCsvFile) {
    const csvRows = parseCsv(await readTextSafe(tsCsvFile.fullPath));
    timeseries = csvRows.map((r) => ({
      ts_utc: r.ts_utc,
      generators_reporting: toNum(r.generators_reporting),
      requests: toNum(r.requests),
      ok: toNum(r.ok),
      errors: toNum(r.errors),
      http_429: toNum(r.http_429),
      combined_rps: toNum(r.combined_rps),
      p50_ms: toNum(r.p50_ms),
      p95_ms: toNum(r.p95_ms),
      p99_ms: toNum(r.p99_ms),
      in_flight_peak_sum: toNum(r.in_flight_peak_sum),
      active_vus_cumulative_sum: toNum(r.active_vus_cumulative_sum),
      distinct_vus_in_tick_sum: toNum(r.distinct_vus_in_tick_sum),
    }));
  }
  const healthProbes = healthFile ? await readJsonSafe(healthFile.fullPath) : null;

  const generators = [];
  for (const gf of genFiles) {
    const g = await readJsonSafe(gf.fullPath);
    if (g) {
      generators.push({
        genId: sanitizeText(g.gen_id || path.basename(gf.name, '.json')),
        requests: toNum(g.requests_total),
        ok: toNum(g.ok_total),
        errors: toNum(g.errors_total),
        http429: toNum(g.http_429_total),
        distinctVus: toNum(g.distinct_active_vus_total),
        peakInFlight: toNum(g.peak_in_flight),
        peakRps1s: toNum(g.peak_rps_1s),
        aborted: Boolean(g.aborted),
      });
    }
  }

  return {
    present: Boolean(summary),
    files,
    summaryPath: summaryFile?.relPath || null,
    summary: summary
      ? {
          runId: sanitizeText(summary.run_id || ''),
          generatedUtc: summary.generated_utc || null,
          targetOrigin: sanitizeText(summary.target_origin || ''),
          pages: Array.isArray(summary.pages) ? summary.pages.map(sanitizeText) : [],
          generatorsCompleted: toNum(summary.generators_completed),
          aborted: Boolean(summary.aborted),
          sharedPlateau: summary.shared_plateau || null,
          overall: summary.overall || null,
          healthProbes: summary.health_probes || null,
          cleanup: summary.cleanup || null,
        }
      : null,
    timeseries: Array.isArray(timeseries) ? timeseries : [],
    generators,
    healthProbesCount: Array.isArray(healthProbes) ? healthProbes.length : 0,
  };
}

async function loadQueueCategory(evidenceDir, files) {
  const summaryFile = files.find((f) => f.name === 'summary.json');
  const stagesFile = files.find((f) => f.name === 'stages.json');
  const summary = summaryFile ? await readJsonSafe(summaryFile.fullPath) : null;
  const stagesDoc = stagesFile ? await readJsonSafe(stagesFile.fullPath) : null;
  const stages = Array.isArray(stagesDoc?.stages)
    ? stagesDoc.stages
    : Array.isArray(stagesDoc)
      ? stagesDoc
      : [];

  return {
    present: Boolean(summary),
    files,
    summaryPath: summaryFile?.relPath || null,
    summary,
    stages,
  };
}

async function loadRoomCategory(evidenceDir, files) {
  const summaryFile = files.find((f) => f.name === 'summary.json');
  const broadcastFile = files.find((f) => f.name === 'broadcast-verification.json');
  const stagesCsvFile = files.find((f) => f.name === 'stages.csv');
  const tsCsvFile = files.find((f) => f.name === 'timeseries-5s.csv');

  const summary = summaryFile ? await readJsonSafe(summaryFile.fullPath) : null;
  const broadcast = broadcastFile ? await readJsonSafe(broadcastFile.fullPath) : null;
  const stagesCsv = stagesCsvFile ? parseCsv(await readTextSafe(stagesCsvFile.fullPath)) : [];
  const timeseriesCsv = tsCsvFile ? parseCsv(await readTextSafe(tsCsvFile.fullPath)) : [];

  return {
    present: Boolean(summary),
    files,
    summaryPath: summaryFile?.relPath || null,
    summary,
    broadcast: broadcast || summary?.broadcastVerification || null,
    stages: stagesCsv.length > 0 ? stagesCsv : Array.isArray(summary?.stages) ? summary.stages : [],
    timeseries: timeseriesCsv,
  };
}

async function loadRaceCategory(evidenceDir, files) {
  const jsonFile =
    files.find((f) => f.name === 'race-load-evidence.json') ||
    files.find((f) => f.ext === '.json');
  const data = jsonFile ? await readJsonSafe(jsonFile.fullPath) : null;

  return {
    present: Boolean(data),
    files,
    summaryPath: jsonFile?.relPath || null,
    data,
  };
}

async function loadFunnelCategory(evidenceDir, files) {
  const file = files.find(f => f.name === 'funnel-load-evidence.json');
  const data = file ? await readJsonSafe(file.fullPath) : null;
  return { present: Boolean(data), files, summaryPath: file?.relPath || null, data };
}

async function loadScaleCategory(evidenceDir, files) {
  const summaryFile = files.find((f) => f.name === 'summary.json');
  const timelineJsonFile = files.find((f) => f.name === 'scale-timeline.json');
  const timelineCsvFile = files.find((f) => f.name === 'scale-timeline.csv');
  const cwCpuFile = files.find((f) => f.name === 'cloudwatch-cpu.json');
  const activitiesFile = files.find((f) => f.name === 'confirmed-activities.json') || files.find((f) => f.name === 'scaling-activities.json');

  const summary = summaryFile ? await readJsonSafe(summaryFile.fullPath) : null;
  let timeline = timelineJsonFile ? await readJsonSafe(timelineJsonFile.fullPath) : null;
  if (!Array.isArray(timeline) && timelineCsvFile) {
    timeline = parseCsv(await readTextSafe(timelineCsvFile.fullPath)).map((r) => ({
      timestamp: r.timestamp,
      elapsed_s: toNum(r.elapsed_s),
      phase: r.phase,
      desired: toNum(r.desired),
      running: toNum(r.running),
      pending: toNum(r.pending),
      latest_cw_cpu_avg: toNum(r.latest_cw_cpu_avg),
      alarm_high: r.alarm_high,
      alarm_low: r.alarm_low,
      scaling_activity_count: toNum(r.scaling_activity_count),
    }));
  }
  const cwCpu = cwCpuFile ? await readJsonSafe(cwCpuFile.fullPath) : [];
  const activities = activitiesFile ? await readJsonSafe(activitiesFile.fullPath) : [];

  return {
    finalStatus: await readJsonSafe(path.join(evidenceDir, 'aws/final-status.json')),
    present: Boolean(summary),
    files,
    summaryPath: summaryFile?.relPath || null,
    summary: summary
      ? {
          ...summary,
          service_name: sanitizeText(summary.service_name || ''),
          cluster: sanitizeText(summary.cluster || ''),
          region: sanitizeText(summary.region || ''),
          image: sanitizeText(summary.image || ''),
          error: summary.error ? sanitizeText(summary.error) : null,
        }
      : null,
    timeline: Array.isArray(timeline) ? timeline : [],
    cwCpu: Array.isArray(cwCpu) ? cwCpu : [],
    activities: Array.isArray(activities)
      ? activities.map((a) => ({
          activityId: sanitizeText(a.ActivityId || ''),
          statusCode: sanitizeText(a.StatusCode || ''),
          description: sanitizeText(a.Description || a.StatusMessage || ''),
          cause: sanitizeText(a.Cause || ''),
          startTime: a.StartTime || null,
          endTime: a.EndTime || null,
        }))
      : [],
  };
}

function buildScreenshotCaption(fileName, summaryMeta) {
  const lower = fileName.toLowerCase();
  const label = fileName.split('-')[0] || 'monitor';
  const windowStr =
    summaryMeta?.window?.fromUtc && summaryMeta?.window?.toUtc
      ? ` (${formatUtc7TimeOnly(summaryMeta.window.fromUtc)}–${formatUtc7TimeOnly(summaryMeta.window.toUtc)} UTC+7)`
      : '';
  if (lower.includes('cloudwatch') || lower.includes('scaling') || lower.includes('alb')) return `CloudWatch AWS — ${fileName}`;
  if (lower.includes('grafana')) {
    return `Bảng điều khiển Grafana booking-2000 — giai đoạn ${label}${windowStr}`;
  }
  if (lower.includes('targets-ingest')) {
    return `Prometheus — trạng thái exporter & số sự kiện ingest (${label})${windowStr}`;
  }
  if (lower.includes('prometheus')) {
    return `Biểu đồ Prometheus workload — giai đoạn ${label}${windowStr}`;
  }
  return `Ảnh chụp giám sát thực tế: ${fileName}${windowStr}`;
}

async function loadMonitorCategory(evidenceDir, files) {
  const summaryFiles = files.filter((f) => f.name.endsWith('-summary.json') || f.name === 'summary.json');
  const summaries = [];
  const summaryByPrefix = new Map();

  for (const sf of summaryFiles) {
    const doc = await readJsonSafe(sf.fullPath);
    if (!doc) continue;
    const prefix = sf.name.replace(/-summary\.json$/, '').replace(/^summary\.json$/, 'overview');
    summaryByPrefix.set(prefix, doc);
    summaries.push({
      prefix,
      relPath: sf.relPath,
      capturedAtUtc: doc.capturedAtUtc || null,
      window: doc.window || null,
      grafanaHealth: doc.grafanaHealth || null,
      activeTargets: Array.isArray(doc.activeTargets) ? doc.activeTargets : [],
      artifacts: Array.isArray(doc.artifacts) ? doc.artifacts : [],
      summary: doc.summary || null,
    });
  }

  const screenshots = [];
  for (const f of files.filter((x) => IMAGE_EXTS.has(x.ext))) {
    const buf = await fs.readFile(f.fullPath);
    const mime =
      f.ext === '.png'
        ? 'image/png'
        : f.ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    const prefix = f.name.split('-')[0];
    const meta = summaryByPrefix.get(prefix) || null;
    screenshots.push({
      name: f.name,
      relPath: f.relPath,
      sizeBytes: f.sizeBytes,
      mime,
      dataUri: `data:${mime};base64,${buf.toString('base64')}`,
      caption: buildScreenshotCaption(f.name, meta),
      capturedAtUtc: meta?.capturedAtUtc || f.mtimeIso,
    });
  }

  return {
    present: screenshots.length > 0 || summaries.length > 0,
    files,
    summaries,
    screenshots,
  };
}

export async function loadBookingEvidenceBundle({ evidenceDir }) {
  const allFiles = [];
  const filesByCategory = {};

  for (const cat of CATEGORIES) {
    const catDir = path.join(evidenceDir, cat);
    const catFiles = await walkDir(catDir, evidenceDir);
    filesByCategory[cat] = catFiles;
    allFiles.push(...catFiles);
  }

  const aws = await loadAwsCategory(evidenceDir, filesByCategory.aws);
  const web = await loadWebCategory(evidenceDir, filesByCategory.web);
  const queue = await loadQueueCategory(evidenceDir, filesByCategory.queue);
  const room = await loadRoomCategory(evidenceDir, filesByCategory.room);
  const race = await loadRaceCategory(evidenceDir, filesByCategory.race);
  const funnel = await loadFunnelCategory(evidenceDir, filesByCategory.funnel);
  const scale = await loadScaleCategory(evidenceDir, filesByCategory.scale);
  const monitor = await loadMonitorCategory(evidenceDir, [...filesByCategory.monitor, ...filesByCategory.aws.filter(f => IMAGE_EXTS.has(f.ext))]);

  const categoryStatus = {
    aws: aws.present,
    web: web.present,
    queue: queue.present,
    room: room.present,
    race: race.present,
    funnel: funnel.present,
    scale: scale.present,
    monitor: monitor.present,
  };

  const missingCategories = CATEGORIES.filter((c) => !categoryStatus[c]);
  const presentCategories = CATEGORIES.filter((c) => categoryStatus[c]);

  const now = new Date();
  const awsMeta = aws.post || aws.baseline || {
    region: 'ap-southeast-1',
    accountMasked: '********4773',
    cluster: 'tixflow72',
  };

  return {
    evidenceDir,
    generatedAtUtc: now.toISOString(),
    generatedAtUtc7: formatUtc7(now),
    awsContext: {
      region: awsMeta.region || 'ap-southeast-1',
      accountMasked: awsMeta.accountMasked || '********4773',
      cluster: awsMeta.cluster || 'tixflow72',
    },
    categories: { aws, web, queue, room, race, funnel, scale, monitor },
    categoryStatus,
    presentCategories,
    missingCategories,
    allFiles,
    totalFiles: allFiles.length,
    hasCompleteEvidence: missingCategories.length === 0 && monitor.screenshots.length > 0,
    hasAnyEvidence: presentCategories.length > 0,
  };
}
