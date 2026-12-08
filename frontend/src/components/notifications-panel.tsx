'use client';

import { useCallback, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Bell, Check } from '@phosphor-icons/react';
import { API_URL, apiGet, apiPatch, formatDateTime, type AppNotification } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from './toast';

/**
 * Notification inbox with live updates. Connects to the NestJS realtime
 * gateway with the access token (auth.token) and prepends
 * `notification.created` events as they arrive.
 */
export function NotificationsPanel({ onLiveEvent }: { onLiveEvent?: () => void }) {
  const { token } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<AppNotification[]>('/notifications');
      setItems(Array.isArray(res) ? res : []);
    } catch {
      // panel stays empty; bookings page handles its own error state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!token) return;
    const socket: Socket = io(API_URL, {
      withCredentials: true,
      transports: ['websocket'],
      reconnectionAttempts: 5,
    });
    socket.on('connect', () => setLive(true));
    socket.on('disconnect', () => setLive(false));
    socket.on('notification.created', (payload: { notification?: AppNotification }) => {
      if (payload?.notification) {
        setItems((prev) => [payload.notification as AppNotification, ...prev].slice(0, 30));
        toast(payload.notification.title, 'info');
        onLiveEvent?.();
      }
    });
    socket.on('booking.created', () => onLiveEvent?.());
    socket.on('booking.cancelled', () => onLiveEvent?.());
    socket.on('booking.updated', () => onLiveEvent?.());
    socket.on('payment.updated', () => onLiveEvent?.());
    return () => {
      socket.disconnect();
    };
  }, [token, toast, onLiveEvent]);

  const markRead = async (id: string) => {
    try {
      await apiPatch(`/notifications/${id}/read`);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      toast('Could not mark as read', 'error');
    }
  };

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <section aria-labelledby="notif-heading" className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="notif-heading" className="flex items-center gap-2 text-base font-semibold text-white">
          <Bell className="size-5 text-cyan-300" aria-hidden /> Notifications
          {unread > 0 ? (
            <span className="mono rounded-full bg-cyan-300 px-2 py-0.5 text-[11px] font-bold text-black">{unread} new</span>
          ) : null}
        </h2>
        <span className="mono flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-zinc-500">
          <span className={`size-1.5 rounded-full ${live ? 'bg-emerald-400' : 'bg-zinc-600'}`} aria-hidden />
          {live ? 'Live' : 'Offline'}
        </span>
      </div>

      {loading ? (
        <p className="py-6 text-sm text-zinc-500">Loading notifications…</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-sm text-zinc-500">No notifications yet. Booking confirmations and reminders land here.</p>
      ) : (
        <ul className="mt-4 max-h-80 divide-y divide-white/8 overflow-y-auto pr-1">
          {items.map((n) => (
            <li key={n.id} className="flex items-start gap-3 py-3">
              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-zinc-700' : 'bg-cyan-300'}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${n.isRead ? 'text-zinc-400' : 'font-medium text-white'}`}>{n.title}</p>
                <p className="text-sm leading-relaxed text-zinc-500">{n.body}</p>
                <p className="mono mt-1 text-[10px] uppercase tracking-widest text-zinc-600">{formatDateTime(n.createdAt)}</p>
              </div>
              {!n.isRead ? (
                <button
                  type="button"
                  onClick={() => void markRead(n.id)}
                  aria-label="Mark as read"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/15 text-zinc-300 transition hover:border-cyan-300/50 hover:text-cyan-200"
                >
                  <Check className="size-4" aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
