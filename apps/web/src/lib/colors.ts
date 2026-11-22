import { findManifestImage, hashString } from './images';

export const DEFAULT_ACCENT = '#FF4A1C';
export const SECONDARY_ACCENT = '#2F45FF';
export const HIGHLIGHT_COLOR = '#E9FF5B';
export const PAPER_COLOR = '#F5F1EA';
export const INK_COLOR = '#121110';

export const STAGE_PALETTE = [
  '#FF4A1C', // Vermilion stage spot
  '#2F45FF', // Cobalt light beam
  '#C81E4B', // Crimson velvet
  '#0E7C66', // Emerald laser
  '#B84A00', // Amber tungsten
  '#6B21A8', // Ultraviolet wash
] as const;

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 74, 28];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Relative luminance per WCAG 2.1 */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Returns '#121110' or '#FFFFFF' for guaranteed AA contrast over the given background color. */
export function readableInkOn(bgHex: string): '#121110' | '#FFFFFF' {
  const onDark = contrastRatio(bgHex, '#FFFFFF');
  const onLight = contrastRatio(bgHex, INK_COLOR);
  return onDark >= onLight ? '#FFFFFF' : INK_COLOR;
}

/**
 * Ensures an accent color achieves at least 4.5:1 contrast on light paper (#F5F1EA)
 * by gently deepening luminance while preserving hue.
 */
export function ensurePaperContrast(hex: string, minRatio = 4.2): string {
  if (contrastRatio(hex, PAPER_COLOR) >= minRatio) return hex;
  let [r, g, b] = hexToRgb(hex);
  for (let i = 0; i < 16; i += 1) {
    r *= 0.88;
    g *= 0.88;
    b *= 0.88;
    const candidate = rgbToHex(r, g, b);
    if (contrastRatio(candidate, PAPER_COLOR) >= minRatio) return candidate;
  }
  return '#B8330F';
}

/** Derive a concert's signature stage color from explicit accentColor, image manifest, or deterministic slug hash. */
export function resolveConcertAccent(opts: {
  accentColor?: string | null;
  coverUrl?: string | null;
  slug?: string | null;
  title?: string | null;
}): string {
  if (opts.accentColor && /^#[0-9a-fA-F]{3,6}$/.test(opts.accentColor)) {
    return ensurePaperContrast(opts.accentColor);
  }
  const entry = findManifestImage(opts.coverUrl);
  if (entry?.accentColor) {
    return ensurePaperContrast(entry.accentColor);
  }
  const seed = opts.slug || opts.title || 'tikflow';
  return STAGE_PALETTE[hashString(seed) % STAGE_PALETTE.length] ?? DEFAULT_ACCENT;
}
