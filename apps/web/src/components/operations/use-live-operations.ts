'use client';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import type { RealtimeClientEvents, RealtimeServerEvents } from '@tixflow/shared';
import { z } from 'zod';
import { useAuthState } from '@/stores/auth';
import { refreshSession } from '@/lib/auth-session';
export function useLiveOperations(eventId: string) {
  const cache = useQueryClient();
  const role = useAuthState((state) => state.user?.role);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (role !== 'ORGANIZER' && role !== 'ADMIN') return;
    let disposed = false,
      refreshing = false;
    const socket: Socket<RealtimeServerEvents, RealtimeClientEvents> = io(
      process.env.NEXT_PUBLIC_REALTIME_URL ?? `${location.protocol}//${location.hostname}:4000`,
      {
        transports: ['websocket'],
        auth: (cb) => cb({ token: useAuthState.getState().accessToken }),
      },
    );
    const resync = () => {
      void cache.invalidateQueries({ queryKey: ['operations'] });
    };
    socket.on('connect', () =>
      socket.timeout(5000).emit('organizer:event:join', { eventId }, (err, ack) => {
        setLive(!err && ack.ok);
        if (!err && ack.ok) resync();
      }),
    );
    socket.on('disconnect', () => setLive(false));
    socket.on('checkin:updated', (raw) => {
      const hint = z.object({ eventId: z.uuid(), revision: z.number().int() }).safeParse(raw);
      if (hint.success && hint.data.eventId === eventId) resync();
    });
    socket.on('connect_error', (error) => {
      setLive(false);
      const data: unknown = 'data' in error ? error.data : null;
      if (
        typeof data === 'object' &&
        data !== null &&
        'code' in data &&
        data.code === 'UNAUTHENTICATED' &&
        !refreshing
      ) {
        refreshing = true;
        void refreshSession()
          .then(() => {
            if (!disposed) socket.connect();
          })
          .catch(() => {})
          .finally(() => {
            refreshing = false;
          });
      }
    });
    return () => {
      disposed = true;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [eventId, cache, role]);
  return live;
}
