export interface Stop {
  scroll: number;
  x: number;
  y: number;
  width: number;
  angle: number;
  turn: number;
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const ease = (t: number) => t * t * (3 - 2 * t);

export function storyPath(root: HTMLElement, origin: HTMLElement) {
  const w = innerWidth,
    h = innerHeight;
  const compact = w < 960;
  const r = origin.getBoundingClientRect();
  const path: Stop[] = [
    {
      scroll: 0,
      x: r.left + r.width / 2,
      y: r.top + scrollY + r.height / 2,
      width: r.width,
      angle: -10,
      turn: 0,
    },
  ];
  const light = '#f5f1ea',
    dark = '#151412';
  const colors: [number, string][] = [[0, light]];
  const edge = compact ? w * 0.965 : w * 0.967;
  const small = Math.min(w * 0.063, 104);
  const max = document.documentElement.scrollHeight - h;
  function section(id: string) {
    const el = root.querySelector<HTMLElement>('#' + id)!;
    const rect = el.getBoundingClientRect();
    return { top: rect.top + scrollY, height: rect.height };
  }
  function stop(scroll: number, x: number, y: number, width: number, angle: number, turn: number) {
    const at = Math.min(max, scroll);
    if (at <= path[path.length - 1]!.scroll) return;
    path.push({
      scroll: at,
      x: x * w,
      y: y * h,
      width: Math.min(width * w, h * 0.89),
      angle,
      turn,
    });
  }
  function margin(scroll: number, progress: number, angle: number, turn: number) {
    stop(scroll, edge / w, progress, compact ? 0.084 : small / w, angle, turn);
  }
  const rack = section('featured-concerts'),
    office = section('box-office'),
    lineup = section('lineup'),
    venue = section('venue'),
    seats = section('seat-views'),
    studio = section('ticket-showcase'),
    schedule = section('schedule'),
    gallery = section('gallery'),
    faq = section('faq'),
    end = section('cta');
  const toCenter = (scene: typeof rack) => scene.top + scene.height / 2 - h / 2;

  // A single camera crosses each boundary. Preserve contrast where the text switches ink.
  colors.push(
    [office.top - h * 0.95, light],
    [office.top - h * 0.34, '#ff7448'],
    [lineup.top - h * 0.84, '#ff7448'],
    [lineup.top - h * 0.24, light],
    [venue.top - h * 0.62, light],
    [venue.top - h * 0.06, dark],
    [studio.top - h * 0.71, dark],
    [studio.top - h * 0.39, light],
    [gallery.top - h * 0.76, light],
    [gallery.top - h * 0.44, dark],
  );
  if (!compact) {
    stop(h * 0.18, 0.67, 0.29, 0.128, 16, 0.2);
    stop(h * 0.38, 0.827, 0.49, 0.198, 18, 0.46);
    stop(rack.top - h * 0.39, 0.39, 0.54, 0.27, 9, 0.7);
    stop(rack.top, 0.17, 0.72, 0.214, -13, 1);
    stop(rack.top + rack.height - h, 0.17, 0.695, 0.228, 10, 1);
    stop(office.top - h * 0.5, 0.18, 0.4, 0.208, 12, 1.5);
    stop(office.top - h * 0.14, 0.305, 0.55, 0.094, 65, 1.8);
    stop(office.top + h * 0.06, 0.17, 0.78, 0.192, -13, 2);
    stop(office.top + office.height - h * 0.8, 0.17, 0.76, 0.205, -16, 2);
    stop(lineup.top - h * 0.5, 0.5, 0.5, 0.19, 9, 2.5);
    stop(lineup.top, 0.79, 0.46, 0.245, 17, 3);
    stop(lineup.top + lineup.height - h * 0.86, 0.786, 0.62, 0.26, -12, 3);
    stop(toCenter(venue), 0.757, 0.49, 0.334, -15, 4);
    stop(seats.top - h * 0.5, 0.8, 0.58, 0.185, 12, 4);
    stop(toCenter(seats), 0.823, 0.31, 0.153, 10, 4);
  } else {
    stop(h * 0.24, 0.85, 0.32, 0.22, 14, 0.23);
    stop(rack.top - h * 0.5, 0.43, 0.48, 0.47, 14, 0.5);
    margin(rack.top - h * 0.24, 0.38, -18, 1);
    margin(toCenter(rack), 0.88, -22, 1);
    stop(office.top - h * 0.43, 0.745, 0.642, 0.315, 23, 2);
    margin(toCenter(office), 0.8, 25, 2);
    stop(lineup.top - h * 0.51, 0.4, 0.52, 0.4, -15, 2.5);
    margin(toCenter(lineup), 0.83, -19, 3);
    stop(venue.top - h * 0.13, 0.7, 0.275, 0.36, 15, 4);
    margin(toCenter(seats), 0.87, -12, 4);
  }
  if (!compact) stop(studio.top - h * 0.5, 0.48, 0.56, 0.21, 10, 4.5);
  // Land between the title and the print tools, or just after the tools when they wrap.
  const printTitle = root.querySelector('#ticket-showcase h2')!.getBoundingClientRect();
  const tools = root.querySelector('#ticket-showcase [data-print-tools]')!.getBoundingClientRect();
  const wrapped = tools.top >= printTitle.bottom;
  const left = wrapped ? tools.right : printTitle.right;
  const right = wrapped ? w - tools.left : tools.left;
  const space = right - left;
  if (space > 64) {
    const x = (left + right) / (2 * w);
    const y = tools.top + scrollY + tools.height / 2 - studio.top;
    const width = Math.min(space * 0.78, w * (compact ? 0.235 : 0.129)) / w;
    stop(studio.top - h * 0.15, x, y / h + 0.15, width, -16, 5);
    stop(studio.top, x, y / h, width, 11, 5);
    margin(studio.top + Math.min(y, h * 0.24), 0.14, -12, 5);
  } else margin(studio.top - h * 0.16, 0.19, -12, 5);
  margin(toCenter(studio), 0.77, 22, 5);
  if (compact) margin(studio.top + studio.height - h * 0.6, 0.87, -12, 5);
  if (w >= 1160) {
    stop(schedule.top - h * 0.5, 0.45, 0.5, 0.18, 12, 5.5);
    stop(schedule.top - h * 0.09, 0.788, 0.231, 0.212, -14, 6);
    margin(schedule.top + h * 0.26, 0.68, 26, 6);
  } else margin(toCenter(schedule), 0.82, -19, 6);
  margin(gallery.top - h * 0.85, 0.48, -12, 6);
  if (!compact) {
    stop(gallery.top - h * 0.5, 0.5, 0.5, 0.26, -15, 6.5);
    stop(gallery.top, 0.78, 0.255, 0.18, 12, 7);
    margin(toCenter(gallery) + h * 0.21, 0.65, 15, 7);
    stop(faq.top - h * 0.5, 0.45, 0.5, 0.18, -16, 7.5);
    stop(toCenter(faq), 0.203, 0.737, 0.25, 10, 8);
    stop(end.top - h * 0.46, 0.57, 0.46, 0.23, 22, 8.5);
    stop(toCenter(end), 0.74, 0.49, 0.34, -14, 9);
  } else {
    stop(gallery.top - h * 0.52, 0.48, 0.52, 0.42, -15, 6.5);
    margin(toCenter(gallery), 0.88, -13, 7);
    stop(faq.top - h * 0.5, 0.54, 0.5, 0.36, 12, 7.5);
    margin(toCenter(faq), 0.81, 12, 8);
    stop(toCenter(end), 0.72, 0.75, 0.43, -15, 9);
  }
  const dock = root.querySelector<HTMLElement>('[data-pass-dock]');
  if (dock) {
    const rect = dock.getBoundingClientRect();
    const destinationY = rect.top + scrollY + rect.height / 2 - max;
    // Clear the instrument before settling under the return control.
    margin(max - h * 0.47, 0.58, 12, 9.5);
    stop(max, (rect.left + rect.width / 2) / w, destinationY / h, rect.width / w, 11, 10);
  } else margin(max, 0.74, 12, 10);
  return { path, colors };
}
