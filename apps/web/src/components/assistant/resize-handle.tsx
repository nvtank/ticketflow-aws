import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MoveDiagonal2 } from 'lucide-react';

const storageKey = 'tickflow.chat.size';
const hint = 'Kéo hoặc dùng phím mũi tên để đổi kích thước. Bấm để mở rộng hoặc thu về mặc định.';

function resize(panel: HTMLElement, width: number, height: number) {
  panel.style.width = Math.max(0, width) + 'px';
  panel.style.height = Math.max(0, height) + 'px';
}

function remember(panel: HTMLElement) {
  // Read the actual size after the viewport limits in CSS have been applied.
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  resize(panel, width, height);
  try {
    localStorage.setItem(storageKey, JSON.stringify({ width, height }));
  } catch {
    // Resizing still works when storage is blocked.
  }
}

export function useResizablePanel() {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    try {
      const size = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (panel.current && Number.isFinite(size?.width) && Number.isFinite(size?.height)) {
        resize(panel.current, size.width, size.height);
      }
    } catch {
      // Use the default size if the saved preference is unavailable.
    }
  }, []);
  return panel;
}

export function ResizeHandle({ panel }: { panel: RefObject<HTMLDivElement | null> }) {
  const start = useRef({ x: 0, y: 0, width: 0, height: 0, moved: false });

  return (
    <button
      className="tf-resize"
      type="button"
      data-cursor="hidden"
      aria-label="Đổi kích thước khung chat"
      aria-describedby="tf-resize-hint"
      title={hint}
      onPointerDown={(e) => {
        const el = panel.current;
        if (!el || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = {
          x: e.clientX,
          y: e.clientY,
          width: el.offsetWidth,
          height: el.offsetHeight,
          moved: false,
        };
      }}
      onPointerMove={(e) => {
        const el = panel.current;
        if (!el || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const origin = start.current;
        const dx = origin.x - e.clientX;
        const dy = origin.y - e.clientY;
        if (!origin.moved && Math.hypot(dx, dy) < 4) return;
        origin.moved = true;
        resize(el, origin.width + dx, origin.height + dy);
      }}
      onLostPointerCapture={() => {
        if (panel.current && start.current.moved) remember(panel.current);
      }}
      onClick={(e) => {
        const el = panel.current;
        if (!el || (e.detail && start.current.moved)) return;
        if (el.offsetWidth > 380 || el.offsetHeight > 552) {
          el.style.removeProperty('width');
          el.style.removeProperty('height');
          try {
            localStorage.removeItem(storageKey);
          } catch {
            // The default size has already been restored for this session.
          }
        } else {
          resize(el, 680, 760);
          remember(el);
        }
      }}
      onKeyDown={(e) => {
        const el = panel.current;
        if (!el) return;
        const dx = e.key === 'ArrowLeft' ? 24 : e.key === 'ArrowRight' ? -24 : 0;
        const dy = e.key === 'ArrowUp' ? 24 : e.key === 'ArrowDown' ? -24 : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        resize(el, el.offsetWidth + dx, el.offsetHeight + dy);
        remember(el);
      }}
    >
      <MoveDiagonal2 size={18} aria-hidden />
      <span id="tf-resize-hint" className="sr-only">
        {hint}
      </span>
    </button>
  );
}
