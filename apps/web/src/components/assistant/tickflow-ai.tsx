'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useAuthState } from '@/stores/auth';
import './assistant.css';

const Chat = dynamic(() => import('./chat'), { ssr: false });
export function TickFlowAI() {
  const [open, setOpen] = useState(false);
  const user = useAuthState((s) => s.user);
  const path = usePathname();
  if (/\/(scan|checkout|payment)(\/|$)/.test(path)) return null;
  return (
    <aside className="tf-ai" data-lenis-prevent aria-label="TickFlow AI">
      {open ? (
        <Chat key={user?.id + path + user?.role} close={() => setOpen(false)} />
      ) : (
        <button
          className="tf-ticket"
          type="button"
          aria-label="Mở TickFlow AI"
          aria-haspopup="dialog"
          title="TickFlow AI"
          onClick={() => setOpen(true)}
        >
          <svg width="60" height="40" viewBox="0 0 60 40" aria-hidden="true">
            <path
              fill="var(--orange)"
              d="M6 1h48a5 5 0 0 1 5 5v9a5 5 0 0 0 0 10v9a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5v-9a5 5 0 0 0 0-10V6a5 5 0 0 1 5-5Z"
            />
            <path d="M40 2v36" stroke="currentColor" strokeDasharray="2 3" />
            <path d="M46 11v18m3-18v18m3-18v18" stroke="currentColor" strokeWidth="1.6" />
            <text x="11" y="27" fill="currentColor">
              AI
            </text>
          </svg>
        </button>
      )}
    </aside>
  );
}
