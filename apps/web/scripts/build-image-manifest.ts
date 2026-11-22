import { readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export type ImageOrientation = 'landscape' | 'portrait' | 'square';

export interface ImageManifestEntry {
  src: string;
  filename: string;
  width: number;
  height: number;
  ratio: number;
  orientation: ImageOrientation;
  dominantColor: string;
  accentColor: string;
  blurDataURL: string;
  alt: string;
}

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const IMAGES_DIR = path.join(WEB_ROOT, 'public', 'images');
const OUTPUT_PATH = path.join(WEB_ROOT, 'src', 'data', 'image-manifest.json');

const ALT_LOOKUP: Record<string, string> = {
  'Concert-Quoc-Gia.jpg': 'Khán đài sân khấu đại nhạc hội tràn ngập ánh đèn và biển người cổ vũ',
  'live-stage.jpg': 'Ánh sáng sân khấu concert rực rỡ chiếu qua khán phòng trực tiếp',
  'live-crowd.jpg': 'Khán giả hòa mình vào bầu không khí lễ hội âm nhạc ngoài trời',
  '083A0326-Web.jpg': 'Nghệ sĩ trình diễn trực tiếp trên sân khấu ánh sáng tương phản',
  'atsh-concert-1753259796-8984-1753260121-2839-4949.jpg':
    'Toàn cảnh đêm diễn concert quy mô lớn với hệ thống sân khấu nhiều tầng',
  'capital-one-arena-concert-washington-dc-2026-698e0f39b3dc6.jpg':
    'Đấu trường hòa nhạc với ánh sáng sân khấu lan tỏa khắp khán đài',
  'concert1-1750149118639287512796.jpg':
    'Khoảnh khắc bùng nổ ánh sáng và pháo sáng tại đêm diễn âm nhạc',
  'dan_line-up_khung_do_bo_y-concert_MMNE.png':
    'Poster giới thiệu đội hình nghệ sĩ trình diễn tại concert âm nhạc',
  'microphone.jpg': 'Cận cảnh micro sân khấu dưới ánh đèn ấm chuẩn bị cho tiết mục live',
  'flow-sport.jpg': 'Không khí sôi động tại đấu trường sự kiện thể thao và âm nhạc trực tiếp',
  'poster-am-nhac-21.jpg': 'Áp phích thiết kế nghệ thuật cho đêm diễn âm nhạc đương đại',
  'poster-ngang.jpg': 'Banner sân khấu đêm nhạc đa sắc màu theo khổ ngang',
  '1storyanhtraipc_1.jpg': 'Khoảnh khắc giao lưu đầy cảm xúc giữa nghệ sĩ và khán giả',
  '110-1791182967-thumbnail.jpg':
    'Biển ánh sáng sân khấu và khán giả hòa nhịp trong đêm đại nhạc hội trực tiếp',
  '85337298817492657199009388287104889006817358n-124748-1792391062555-17923910630301309317130.webp':
    'Poster dọc giới thiệu nghệ sĩ trình diễn trên sân khấu concert',
  'publicmedia_thumbcong-bo-ve.mp4.webp':
    'Ấn phẩm dọc công bố hạng vé và lịch mở bán đêm diễn',
  '32a3931cfb979a9a8e120c838f164343.jpg':
    'Chân dung sân khấu với hiệu ứng ánh sáng rực rỡ hướng về khán giả',
  '8d042fb2233fdf13cfce4860d8b71049.jpg':
    'Khoảnh khắc biểu diễn giàu cảm xúc dưới ánh đèn tím xanh trên sân khấu',
  '683bc0fbd752f810e97a2af8c50d0fcd.jpg':
    'Nghệ sĩ cầm micro giữa luồng sáng đỏ ấm trong không gian concert',
  'cc636e5d3ed0bec044d47fdfd6b5b6b0.jpg':
    'Khung hình dọc ghi lại nhịp điệu sân khấu đêm nhạc đương đại',
  'dacb50aecbf3849516b7e282569f8ea9.jpg':
    'Chân dung nghệ sĩ biểu diễn trong đêm nhạc ánh sáng sắc nét',
  '4-1755309204482666527331.webp':
    'Ấn phẩm sự kiện trực tiếp với bố cục nổi bật trên nền ánh sáng sân khấu',
  '566w-BEyX7iu8utA.webp':
    'Thiết kế poster đêm nhạc theo phong cách in ấn đương đại',
  '566w-zlAE2PSPmBs.webp':
    'Poster concert sáng màu tối giản mang phong cách tạp chí nghệ thuật',
  '532265395_122120571950936185_4927924542096246852_n-101527_143-112553.jpg':
    'Khoảnh khắc nghệ sĩ biểu diễn cận cảnh dưới đèn rọi sân khấu',
  'im12ages.jpg':
    'Poster nghệ thuật tông hồng phấn cho đêm diễn âm nhạc indie',
};

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function classifyOrientation(ratio: number): ImageOrientation {
  if (ratio >= 1.25) return 'landscape';
  if (ratio <= 0.85) return 'portrait';
  return 'square';
}

function buildAlt(filename: string, orientation: ImageOrientation): string {
  if (ALT_LOOKUP[filename]) return ALT_LOOKUP[filename];
  if (orientation === 'portrait') {
    return 'Chân dung nghệ sĩ và không khí trình diễn trên sân khấu concert';
  }
  if (orientation === 'square') {
    return 'Khoảnh khắc nghệ thuật sân khấu và khán giả trong đêm diễn trực tiếp';
  }
  return 'Toàn cảnh sân khấu ánh sáng và khán giả tại đêm concert trực tiếp';
}

/**
 * Extracts both raw sharp stats dominantColor (for placeholder tint) and a vibrant,
 * WCAG-AA-friendly stage accentColor (suitable for light-paper typography & ticket accents).
 */
async function extractColors(filePath: string): Promise<{ dominantColor: string; accentColor: string }> {
  const stats = await sharp(filePath).rotate().stats();
  const dom = stats.dominant;
  const rawDominant = rgbToHex(dom.r, dom.g, dom.b);

  const { data } = await sharp(filePath)
    .rotate()
    .resize(32, 32, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Bucket saturated mid-tone pixels into 24 hue bins to find the truest stage lighting hue
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  let totalWeight = 0;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.22 || l < 0.14 || l > 0.86) continue;
    const weight = s * s * (1 - Math.abs(l - 0.5) * 1.4);
    const idx = Math.floor(((h % 360) / 360) * 24) % 24;
    bins[idx]!.weight += weight;
    bins[idx]!.r += r * weight;
    bins[idx]!.g += g * weight;
    bins[idx]!.b += b * weight;
    totalWeight += weight;
  }

  let accentColor = '#FF4A1C';
  if (totalWeight > 0) {
    bins.sort((a, b) => b.weight - a.weight);
    const best = bins[0]!;
    if (best.weight > 0) {
      const avgR = best.r / best.weight;
      const avgG = best.g / best.weight;
      const avgB = best.b / best.weight;
      const [h, s, l] = rgbToHsl(avgR, avgG, avgB);
      // Clamp lightness into [0.36, 0.50] and boost saturation so it reads vibrantly on #F5F1EA paper
      const tunedS = Math.max(0.68, Math.min(0.92, s * 1.15));
      const tunedL = Math.max(0.36, Math.min(0.49, l));
      const [tr, tg, tb] = hslToRgb(h, tunedS, tunedL);
      accentColor = rgbToHex(tr, tg, tb);
    }
  }

  // Soft paper-harmonized dominant color when raw dominant is near-pure black
  const [dh, ds, dl] = rgbToHsl(dom.r, dom.g, dom.b);
  const dominantColor =
    dl < 0.08
      ? rgbToHex(...hslToRgb(dh || 28, Math.min(0.28, ds + 0.14), 0.78))
      : rawDominant;

  return { dominantColor, accentColor };
}

async function buildManifest() {
  const entries = await readdir(IMAGES_DIR, { withFileTypes: true });
  const imageFiles = entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const manifest: ImageManifestEntry[] = [];

  for (const filename of imageFiles) {
    const filePath = path.join(IMAGES_DIR, filename);
    const img = sharp(filePath).rotate();
    const meta = await img.metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (!width || !height) continue;

    const ratio = Number((width / height).toFixed(3));
    const orientation = classifyOrientation(ratio);
    const { dominantColor, accentColor } = await extractColors(filePath);

    const blurBuffer = await sharp(filePath)
      .rotate()
      .resize(20, 20, { fit: 'inside' })
      .webp({ quality: 45 })
      .toBuffer();
    const blurDataURL = `data:image/webp;base64,${blurBuffer.toString('base64')}`;

    const encodedName = encodeURIComponent(filename);
    manifest.push({
      src: `/images/${encodedName}`,
      filename,
      width,
      height,
      ratio,
      orientation,
      dominantColor,
      accentColor,
      blurDataURL,
      alt: buildAlt(filename, orientation),
    });
  }

  manifest.sort(
    (a, b) => b.width * b.height - a.width * a.height || a.filename.localeCompare(b.filename),
  );

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const landscapes = manifest.filter((m) => m.orientation === 'landscape');
  const portraits = manifest.filter((m) => m.orientation === 'portrait');
  const squares = manifest.filter((m) => m.orientation === 'square');

  console.log(`\n[image-manifest] Scanned ${manifest.length} images from public/images:`);
  console.log(
    `  landscape: ${landscapes.length} | portrait: ${portraits.length} | square: ${squares.length}\n`,
  );

  const assignmentRows = [
    {
      section: 'Hero (WebGL backdrop / LCP)',
      required: 'landscape (highest res)',
      image: landscapes[0]?.filename ?? 'N/A',
      size: landscapes[0] ? `${landscapes[0].width}x${landscapes[0].height}` : '-',
      accent: landscapes[0]?.accentColor ?? '-',
    },
    ...portraits.slice(0, 6).map((img, i) => ({
      section: `Featured Concerts Card #${i + 1}`,
      required: 'portrait (3:4 / 4:5)',
      image: img.filename,
      size: `${img.width}x${img.height}`,
      accent: img.accentColor,
    })),
    ...portraits.slice(6, 12).map((img, i) => ({
      section: `Lineup Artist Hover #${i + 1}`,
      required: 'portrait (face upper 1/3)',
      image: img.filename,
      size: `${img.width}x${img.height}`,
      accent: img.accentColor,
    })),
    ...landscapes.slice(1, 5).map((img, i) => ({
      section: `Venue Parallax Strip #${i + 1}`,
      required: 'landscape (full-bleed)',
      image: img.filename,
      size: `${img.width}x${img.height}`,
      accent: img.accentColor,
    })),
    {
      section: '3D Ticket Showcase Artwork',
      required: 'portrait / square',
      image: (portraits[12] ?? squares[0] ?? portraits[0])?.filename ?? 'N/A',
      size: (portraits[12] ?? squares[0] ?? portraits[0])
        ? `${(portraits[12] ?? squares[0] ?? portraits[0])!.width}x${(portraits[12] ?? squares[0] ?? portraits[0])!.height}`
        : '-',
      accent: (portraits[12] ?? squares[0] ?? portraits[0])?.accentColor ?? '-',
    },
    {
      section: 'CTA / Footer Banner',
      required: 'landscape',
      image: landscapes[5]?.filename ?? landscapes[0]?.filename ?? 'N/A',
      size: landscapes[5] ? `${landscapes[5].width}x${landscapes[5].height}` : '-',
      accent: landscapes[5]?.accentColor ?? '-',
    },
    {
      section: 'OG / Social Share',
      required: 'landscape (~1.91:1)',
      image:
        landscapes.find((l) => l.ratio >= 1.7 && l.ratio <= 2.0)?.filename ??
        landscapes[0]?.filename ??
        'N/A',
      size: (() => {
        const og = landscapes.find((l) => l.ratio >= 1.7 && l.ratio <= 2.0) ?? landscapes[0];
        return og ? `${og.width}x${og.height}` : '-';
      })(),
      accent: (landscapes.find((l) => l.ratio >= 1.7 && l.ratio <= 2.0) ?? landscapes[0])?.accentColor ?? '-',
    },
    {
      section: 'Gallery Masonry (mixed 9 tiles)',
      required: 'mixed landscape/portrait/square',
      image: `${squares.length} sq + 4 port + 4 land (alternating)`,
      size: 'varied',
      accent: 'per-tile',
    },
  ];

  console.log('[image-manifest] Section Assignment Table:');
  console.table(assignmentRows);
}

buildManifest().catch((error) => {
  console.error('[image-manifest] Failed:', error);
  process.exit(1);
});
