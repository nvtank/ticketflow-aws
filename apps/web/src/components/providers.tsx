'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { Toaster } from 'sonner';
import { ApiClientError } from '@/lib/api-client';
import { SessionProvider } from '@/components/auth/session-provider';
import { MotionProvider } from '@/components/motion/reveal';
import { SmoothScrollProvider } from '@/providers/SmoothScrollProvider';
import { CursorProvider } from '@/providers/CursorProvider';
import { StageProvider } from '@/providers/StageProvider';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: true,
            retry: (failureCount, error) =>
              failureCount < 1 &&
              (!(error instanceof ApiClientError) || error.status >= 500 || error.status === 0),
          },
          mutations: { retry: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SmoothScrollProvider>
        <StageProvider>
          <CursorProvider>
            <MotionProvider>
              <SessionProvider>{children}</SessionProvider>
            </MotionProvider>
          </CursorProvider>
        </StageProvider>
      </SmoothScrollProvider>
      <Toaster
        theme="light"
        position="bottom-right"
        closeButton
        toastOptions={{
          classNames: {
            toast:
              '!rounded-[10px] !border !border-dashed !border-ink/30 !bg-paper-2 !text-ink !shadow-[0_14px_34px_-12px_rgba(18,17,16,0.22)] !font-sans',
            title: '!font-semibold !text-ink',
            description: '!text-ink-soft !text-xs',
            actionButton: '!bg-ink !text-paper !font-mono !text-[11px] !uppercase',
          },
        }}
      />
    </QueryClientProvider>
  );
}
