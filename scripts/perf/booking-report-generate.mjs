#!/usr/bin/env node
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { CATEGORIES, loadBookingEvidenceBundle } from './booking-report-evidence.mjs';
import { renderBookingReportHtml, renderBookingReportMarkdown } from './booking-report-template.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_EVIDENCE_DIR = path.join(REPO_ROOT, 'docs/evidence/booking-2000');
const SCRATCH_DIR = '/dev/shm/tick-preview';

function parseArgs(argv) {
  const opts = {
    mode: 'auto', // auto | preview | final
    preview: false,
    allowPartial: false,
    noPdf: false,
    noMd: false,
    evidenceDir: DEFAULT_EVIDENCE_DIR,
    outPdf: null,
    outMd: null,
    outHtml: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (arg === '--preview') opts.preview = true;
    else if (arg === '--allow-partial') opts.allowPartial = true;
    else if (arg === '--no-pdf') opts.noPdf = true;
    else if (arg === '--no-md') opts.noMd = true;
    else if (arg === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = path.resolve(argv[++i]);
    else if (arg === '--out-pdf' && argv[i + 1]) opts.outPdf = path.resolve(argv[++i]);
    else if (arg === '--out-md' && argv[i + 1]) opts.outMd = path.resolve(argv[++i]);
    else if (arg === '--out-html' && argv[i + 1]) opts.outHtml = path.resolve(argv[++i]);
    else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: node scripts/perf/booking-report-generate.mjs [options]

Options:
  --mode <auto|preview|final>  Report mode (default: auto; final requires complete real evidence)
  --preview                    Write all outputs (HTML, PDF, MD) into /dev/shm/tick-preview/ only
  --allow-partial              Allow --mode final when some categories are still missing
  --evidence-dir <dir>         Evidence root (default: docs/evidence/booking-2000)
  --out-pdf <file>             Output A4 PDF path
  --out-md <file>              Output Markdown report path
  --out-html <file>            Output intermediate HTML path (always defaults to /dev/shm/tick-preview/)
  --no-pdf                     Skip PDF rendering
  --no-md                      Skip Markdown writing
`);
      process.exit(0);
    }
  }
  return opts;
}

async function resolveChromeExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/run/current-system/sw/bin/google-chrome-stable',
    '/run/current-system/sw/bin/chromium',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      await fs.access(bin);
      return bin;
    } catch {
      // try next
    }
  }
  return undefined;
}

async function verifyMarkdownLinks(markdown, evidenceDir) {
  const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
  const checked = [];
  const broken = [];
  let match;
  while ((match = linkRe.exec(markdown)) !== null) {
    const rawTarget = match[1].trim();
    if (/^(?:https?:|mailto:|#)/i.test(rawTarget)) continue;
    const cleanTarget = rawTarget.split('#')[0].split('?')[0];
    const resolved = path.resolve(evidenceDir, cleanTarget);
    checked.push(cleanTarget);
    if (!fsSync.existsSync(resolved)) {
      broken.push(cleanTarget);
    }
  }
  return { checkedCount: checked.length, broken };
}

function estimatePdfPages(pdfBytes) {
  const latin = pdfBytes.toString('latin1');
  const matches = latin.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
}

async function renderPdfWithPlaywright({ html, outPdf, isPreview, awsContext }) {
  const tmpDir = path.join(SCRATCH_DIR, 'tmp');
  const cacheDir = path.join(SCRATCH_DIR, 'cache');
  await fs.mkdir(tmpDir, { recursive: true });
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.mkdir(path.dirname(outPdf), { recursive: true });

  const ldFile = path.join(SCRATCH_DIR, 'ld');
  const ldPath = fsSync.existsSync(ldFile)
    ? fsSync.readFileSync(ldFile, 'utf8').trim()
    : process.env.LD_LIBRARY_PATH || '';

  const executablePath = await resolveChromeExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    env: {
      ...process.env,
      TMPDIR: tmpDir,
      XDG_CACHE_HOME: cacheDir,
      ...(ldPath ? { LD_LIBRARY_PATH: ldPath } : {}),
    },
    args: ['--disable-gpu', '--disable-dev-shm-usage', '--no-sandbox'],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
    await page.setContent(html, { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' });

    const layoutCheck = await page.evaluate(() => {
      const root = document.documentElement;
      const overflowPx = Math.max(0, root.scrollWidth - root.clientWidth);
      const imgs = Array.from(document.querySelectorAll('img'));
      const brokenImages = imgs.filter((img) => !img.complete || img.naturalWidth === 0).length;
      const svgNodes = Array.from(document.querySelectorAll('svg'));
      const svgs = svgNodes.length;
      const svgTextOverflow = svgNodes.reduce((total, svg) => total + Array.from(svg.querySelectorAll('text')).filter(t => { const b=t.getBBox(); const v=svg.viewBox.baseVal; return b.x < v.x - 2 || b.x+b.width > v.x+v.width+2; }).length, 0);
      const tables = Array.from(document.querySelectorAll('table'));
      const overflowingTables = tables.filter((t) => t.scrollWidth > t.clientWidth + 2).length;
      return {
        overflowPx,
        imageCount: imgs.length,
        brokenImages,
        svgCount: svgs,
        svgTextOverflow,
        tableCount: tables.length,
        overflowingTables,
      };
    });

    const headerTemplate = `
      <div style="width:100%;font-family:'Noto Sans',sans-serif;font-size:7.3pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;align-items:center;">
        <span>TICKFLOW — Báo cáo booking-2000 (${awsContext.region} · ${awsContext.accountMasked})</span>
        <span>${isPreview ? 'XEM TRƯỚC (CHỜ ĐỦ DỮ LIỆU THỰC)' : 'CHỨNG CỨ KIỂM THỬ THỰC TẾ'}</span>
      </div>`;

    const footerTemplate = `
      <div style="width:100%;font-family:'Noto Sans',sans-serif;font-size:7.3pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;align-items:center;">
        <span>Phân biệt Cục bộ 2.000 TK · Web HTML công khai · Scale tổng hợp · Mock Payment</span>
        <span>Trang <span class="pageNumber"></span> / <span class="totalPages"></span></span>
      </div>`;

    await page.pdf({
      path: outPdf,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate,
      footerTemplate,
      margin: {
        top: '16mm',
        right: '14mm',
        bottom: '17mm',
        left: '14mm',
      },
    });

    const pdfBytes = await fs.readFile(outPdf);
    return {
      ...layoutCheck,
      pdfBytes: pdfBytes.length,
      pdfPages: estimatePdfPages(pdfBytes),
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const bundle = await loadBookingEvidenceBundle({ evidenceDir: opts.evidenceDir });

  if (opts.mode === 'final' && !bundle.hasCompleteEvidence && !opts.allowPartial) {
    const missing = [...bundle.missingCategories];
    if (bundle.categories.monitor.screenshots.length === 0 && !missing.includes('monitor')) {
      missing.push('monitor (0 PNG screenshots)');
    }
    console.error(
      `[booking-report-generate] LỖI: --mode final yêu cầu đầy đủ dữ liệu thực tế cho ${CATEGORIES.join(', ')}, nhưng còn thiếu: ${missing.join(', ')}. Không xuất số liệu giả lập.`,
    );
    process.exit(2);
  }

  const effectiveMode =
    opts.preview || opts.mode === 'preview' || (!bundle.hasCompleteEvidence && opts.mode !== 'final')
      ? 'preview'
      : 'final';
  const isPreview = effectiveMode === 'preview';

  const html = renderBookingReportHtml(bundle, { mode: effectiveMode });
  const markdown = renderBookingReportMarkdown(bundle, { mode: effectiveMode });

  const outHtml =
    opts.outHtml ||
    path.join(
      SCRATCH_DIR,
      isPreview ? 'bao-cao-booking-2000-preview.html' : 'bao-cao-booking-2000.html',
    );
  const outPdf =
    opts.outPdf ||
    (opts.preview || isPreview
      ? path.join(SCRATCH_DIR, 'bao-cao-booking-2000-preview.pdf')
      : path.join(opts.evidenceDir, 'bao-cao-booking-2000.pdf'));
  const outMd =
    opts.outMd ||
    (opts.preview || isPreview
      ? path.join(SCRATCH_DIR, 'bao-cao-booking-2000-preview.md')
      : path.join(opts.evidenceDir, 'bao-cao-booking-2000.md'));

  await fs.mkdir(path.dirname(outHtml), { recursive: true });
  await fs.writeFile(outHtml, html, 'utf8');

  if (!opts.noMd) {
    await fs.mkdir(path.dirname(outMd), { recursive: true });
    await fs.writeFile(outMd, markdown, 'utf8');
  }

  const linkVerification = await verifyMarkdownLinks(markdown, opts.evidenceDir);

  let pdfVerification = null;
  if (!opts.noPdf) {
    pdfVerification = await renderPdfWithPlaywright({
      html,
      outPdf,
      isPreview,
      awsContext: bundle.awsContext,
    });
  }

  console.log(
    JSON.stringify(
      {
        mode: effectiveMode,
        generatedAtUtc7: bundle.generatedAtUtc7,
        evidenceFiles: bundle.totalFiles,
        categoryStatus: bundle.categoryStatus,
        missingCategories: bundle.missingCategories,
        monitorScreenshots: bundle.categories.monitor.screenshots.length,
        linkVerification,
        pdfVerification,
        outputs: {
          html: outHtml,
          pdf: opts.noPdf ? null : outPdf,
          markdown: opts.noMd ? null : outMd,
        },
      },
      null,
      2,
    ),
  );

  if (linkVerification.broken.length > 0) {
    console.error('[booking-report-generate] Broken Markdown links:', linkVerification.broken);
    process.exit(3);
  }
  if (pdfVerification && (pdfVerification.brokenImages > 0 || pdfVerification.overflowPx > 4 || pdfVerification.svgTextOverflow > 0)) {
    console.error('[booking-report-generate] PDF layout check failed:', pdfVerification);
    process.exit(4);
  }
}

main().catch((err) => {
  console.error('[booking-report-generate] Fatal error:', err);
  process.exit(1);
});
