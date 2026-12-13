#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { loadEvidenceBundle } from './report-evidence.mjs';
import { renderReportHtml, renderReportMarkdown } from './report-template.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_EVIDENCE_DIR = path.join(REPO_ROOT, 'docs/evidence/load-2000');
const DEFAULT_PREVIEW_DIR = '/dev/shm/tick-preview';

function parseArgs(argv) {
  const opts = {
    mode: 'auto', // auto | template | final
    preview: false,
    noPdf: false,
    noMd: false,
    evidenceDir: DEFAULT_EVIDENCE_DIR,
    outPdf: null,
    outMd: null,
    outHtml: null,
    configPath: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (arg === '--preview') opts.preview = true;
    else if (arg === '--no-pdf') opts.noPdf = true;
    else if (arg === '--no-md') opts.noMd = true;
    else if (arg === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = path.resolve(argv[++i]);
    else if (arg === '--out-pdf' && argv[i + 1]) opts.outPdf = path.resolve(argv[++i]);
    else if (arg === '--out-md' && argv[i + 1]) opts.outMd = path.resolve(argv[++i]);
    else if (arg === '--out-html' && argv[i + 1]) opts.outHtml = path.resolve(argv[++i]);
    else if (arg === '--config' && argv[i + 1]) opts.configPath = path.resolve(argv[++i]);
    else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: node scripts/perf/report-generate.mjs [options]

Options:
  --mode <auto|template|final>  Report mode (default: auto; final requires actual evidence)
  --preview                     Write preview PDF/HTML into /dev/shm/tick-preview (saves disk on /)
  --evidence-dir <dir>          Evidence root (default: docs/evidence/load-2000)
  --out-pdf <file>              Output A4 PDF path
  --out-md <file>               Output Markdown summary path
  --out-html <file>             Output intermediate HTML path (default: /dev/shm/tick-preview/...)
  --config <file>               Optional bao-cao-config.json path
  --no-pdf                      Skip PDF rendering
  --no-md                       Skip Markdown writing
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
      // try next candidate
    }
  }
  return undefined;
}

async function renderPdfWithPlaywright({ html, outPdf, isTemplate, awsContext }) {
  await fs.mkdir(path.dirname(outPdf), { recursive: true });
  const executablePath = await resolveChromeExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' });

    const headerTemplate = `
      <div style="width:100%;font-family:'Noto Sans',sans-serif;font-size:7.5pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;align-items:center;">
        <span>TICKFLOW — Báo cáo kiểm thử tải AWS (${awsContext.awsRegion} · ${awsContext.awsAccountMasked})</span>
        <span>${isTemplate ? 'BẢN MẪU (CHỜ DỮ LIỆU THỰC)' : 'DỮ LIỆU KIỂM THỬ THỰC TẾ'}</span>
      </div>`;

    const footerTemplate = `
      <div style="width:100%;font-family:'Noto Sans',sans-serif;font-size:7.5pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;align-items:center;">
        <span>Phân biệt HTTP VUs &amp; Socket.IO (1 tài khoản demo) · Không khẳng định mua vé</span>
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
  } finally {
    await browser.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const bundle = await loadEvidenceBundle({
    repoRoot: REPO_ROOT,
    evidenceDir: opts.evidenceDir,
    configPath: opts.configPath || path.join(opts.evidenceDir, 'bao-cao-config.json'),
    skipEvidence: opts.mode === 'template',
  });

  if (opts.mode === 'final' && !bundle.hasActualResults) {
    console.error(
      '[report-generate] LỖI: --mode final yêu cầu dữ liệu kiểm thử thực tế dưới docs/evidence/load-2000/{cloud,run,sockets,monitor}, nhưng hiện chưa phát hiện tệp chứng cứ nào. Không tạo số liệu giả lập.',
    );
    process.exit(2);
  }

  const effectiveMode =
    opts.mode === 'template' || !bundle.hasActualResults ? 'template' : 'final';
  const isTemplate = effectiveMode === 'template';

  const html = renderReportHtml(bundle, { mode: effectiveMode });
  const markdown = renderReportMarkdown(bundle, { mode: effectiveMode });

  const outHtml =
    opts.outHtml ||
    path.join(
      DEFAULT_PREVIEW_DIR,
      isTemplate ? 'bao-cao-tai-2000-template.html' : 'bao-cao-tai-2000.html',
    );
  const outPdf =
    opts.outPdf ||
    (opts.preview || isTemplate
      ? path.join(DEFAULT_PREVIEW_DIR, 'bao-cao-tai-2000-template.pdf')
      : path.join(opts.evidenceDir, 'bao-cao-tai-2000.pdf'));
  const outMd = opts.outMd || path.join(opts.evidenceDir, 'bao-cao-tai-2000.md');

  await fs.mkdir(path.dirname(outHtml), { recursive: true });
  await fs.writeFile(outHtml, html, 'utf8');

  if (!opts.noMd) {
    await fs.mkdir(path.dirname(outMd), { recursive: true });
    await fs.writeFile(outMd, markdown, 'utf8');
  }

  if (!opts.noPdf) {
    await renderPdfWithPlaywright({
      html,
      outPdf,
      isTemplate,
      awsContext: bundle.awsContext,
    });
  }

  console.log(
    JSON.stringify(
      {
        mode: effectiveMode,
        generatedAtUtc7: bundle.generatedAtUtc7,
        evidenceFiles: bundle.totalFiles,
        httpTests: bundle.httpTests.length,
        socketTests: bundle.socketTests.length,
        monitorSeries: bundle.monitorSeries.length,
        screenshots: bundle.screenshots.length,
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
}

main().catch((err) => {
  console.error('[report-generate] Fatal error:', err);
  process.exit(1);
});
