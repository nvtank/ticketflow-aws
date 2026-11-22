import rawManifest from '@/data/image-manifest.json';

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

export const imageManifest = rawManifest as ImageManifestEntry[];

const byFilename = new Map<string, ImageManifestEntry>(
  imageManifest.map((entry) => [entry.filename, entry]),
);

const bySrc = new Map<string, ImageManifestEntry>(
  imageManifest.map((entry) => [entry.src, entry]),
);

export const landscapeImages = imageManifest.filter((m) => m.orientation === 'landscape');
export const portraitImages = imageManifest.filter((m) => m.orientation === 'portrait');
export const squareImages = imageManifest.filter((m) => m.orientation === 'square');
export const ticketArtworkImages = imageManifest.filter(
  (m) => m.orientation === 'portrait' || m.orientation === 'square',
);

function pick(filename: string, fallbackList: ImageManifestEntry[], fallbackIndex = 0): ImageManifestEntry {
  return byFilename.get(filename) ?? fallbackList[fallbackIndex % fallbackList.length] ?? imageManifest[0]!;
}

/**
 * Curated, watermark-free, strictly orientation-matched section assignments.
 * No image repeats within the same viewport or adjacent sections.
 */
export const STAGE_IMAGES = {
  /** High-res golden stage haze & crowd — ideal for Daylight Stage light backdrop */
  hero: pick('live-stage.jpg', landscapeImages, 0),

  /** 6 portrait posters (3:4 / 4:5) for horizontal pinned Featured Concerts */
  featuredConcerts: [
    pick(
      '85337298817492657199009388287104889006817358n-124748-1792391062555-17923910630301309317130.webp',
      portraitImages,
      0,
    ),
    pick('dacb50aecbf3849516b7e282569f8ea9.jpg', portraitImages, 1),
    pick('32a3931cfb979a9a8e120c838f164343.jpg', portraitImages, 2),
    pick('683bc0fbd752f810e97a2af8c50d0fcd.jpg', portraitImages, 3),
    pick('poster-am-nhac-21.jpg', portraitImages, 4),
    pick('cc636e5d3ed0bec044d47fdfd6b5b6b0.jpg', portraitImages, 5),
  ],

  /** 6 distinct portrait images (upper-third subject focus) for Lineup cursor preview */
  lineupPortraits: [
    pick('8d042fb2233fdf13cfce4860d8b71049.jpg', portraitImages, 6),
    pick('532265395_122120571950936185_4927924542096246852_n-101527_143-112553.jpg', portraitImages, 7),
    pick('4-1755309204482666527331.webp', portraitImages, 8),
    pick('dan_line-up_khung_do_bo_y-concert_MMNE.png', portraitImages, 9),
    pick('publicmedia_thumbcong-bo-ve.mp4.webp', portraitImages, 10),
    pick('im12ages.jpg', portraitImages, 11),
  ],

  /** 4 full-bleed landscapes for Venue / Experience parallax section */
  venueLandscapes: [
    pick('atsh-concert-1753259796-8984-1753260121-2839-4949.jpg', landscapeImages, 1),
    pick('capital-one-arena-concert-washington-dc-2026-698e0f39b3dc6.jpg', landscapeImages, 2),
    pick('live-crowd.jpg', landscapeImages, 3),
    pick('083A0326-Web.jpg', landscapeImages, 4),
  ],

  /** Portrait / square artworks for the 3D Ticket Showcase & template switcher */
  ticketShowcase: [
    pick('concert1-1750149118639287512796.jpg', squareImages, 0),
    pick('dacb50aecbf3849516b7e282569f8ea9.jpg', portraitImages, 1),
    pick(
      '85337298817492657199009388287104889006817358n-124748-1792391062555-17923910630301309317130.webp',
      portraitImages,
      0,
    ),
    pick('32a3931cfb979a9a8e120c838f164343.jpg', portraitImages, 2),
  ],

  /** Mixed masonry gallery: alternating portrait / landscape / square for rhythmic layout */
  galleryMasonry: [
    pick('concert1-1750149118639287512796.jpg', squareImages, 0),
    pick('microphone.jpg', landscapeImages, 5),
    pick('683bc0fbd752f810e97a2af8c50d0fcd.jpg', portraitImages, 3),
    pick('Concert-Quoc-Gia.jpg', landscapeImages, 6),
    pick('cc636e5d3ed0bec044d47fdfd6b5b6b0.jpg', portraitImages, 5),
    pick('f3b23b82a1a536807aab03334ea61b75.jpg', landscapeImages, 7),
    pick('32a3931cfb979a9a8e120c838f164343.jpg', portraitImages, 2),
    pick('flow-sport.jpg', landscapeImages, 8),
    pick('1792039071165-3847917538776021265-3847917538776021265-7607d2c0c1d3d368c76d4b18cd64b39d-1792045997674-17920460465742090923083.webp', landscapeImages, 9),
  ],

  /** Wide crowd banner for final CTA */
  ctaBanner: pick('Concert-Quoc-Gia.jpg', landscapeImages, 6),

  /** OG share image (~1.78-1.91:1 landscape) */
  og: pick('poster-ngang.jpg', landscapeImages, 5),

  /** Navigation menu preview thumbnails (landscape) */
  menuPreviews: {
    '/events': pick('live-crowd.jpg', landscapeImages, 3),
    '/artists': pick('083A0326-Web.jpg', landscapeImages, 4),
    '/my-tickets': pick('microphone.jpg', landscapeImages, 5),
    '/organizer/events/new': pick('atsh-concert-1753259796-8984-1753260121-2839-4949.jpg', landscapeImages, 1),
    '/community': pick('Concert-Quoc-Gia.jpg', landscapeImages, 6),
    '/about': pick('live-stage.jpg', landscapeImages, 0),
    '/guide': pick('capital-one-arena-concert-washington-dc-2026-698e0f39b3dc6.jpg', landscapeImages, 2),
  } as Record<string, ImageManifestEntry>,
};

export function findManifestImage(srcOrUrl?: string | null): ImageManifestEntry | undefined {
  if (!srcOrUrl) return undefined;
  const direct = bySrc.get(srcOrUrl);
  if (direct) return direct;
  try {
    const pathname = new URL(srcOrUrl).pathname;
    return bySrc.get(pathname) ?? byFilename.get(decodeURIComponent(pathname.split('/').pop() ?? ''));
  } catch {
    const clean = srcOrUrl.split('?')[0] ?? srcOrUrl;
    return bySrc.get(clean) ?? byFilename.get(decodeURIComponent(clean.split('/').pop() ?? ''));
  }
}

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/** Deterministic portrait/square poster for any concert without an explicit coverUrl */
export function getConcertPortrait(key: string, index = 0): ImageManifestEntry {
  const pool = STAGE_IMAGES.featuredConcerts;
  const idx = (hashString(key || 'tikflow') + index) % pool.length;
  return pool[idx] ?? portraitImages[0]!;
}

/** Deterministic landscape hero/banner for any concert without a landscape coverUrl */
export function getConcertLandscape(key: string, index = 0): ImageManifestEntry {
  const pool = [STAGE_IMAGES.hero, ...STAGE_IMAGES.venueLandscapes];
  const idx = (hashString(key || 'tikflow') + index) % pool.length;
  return pool[idx] ?? landscapeImages[0]!;
}
