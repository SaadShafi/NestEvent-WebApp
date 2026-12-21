"use client";

import { useEffect } from "react";
import { bootstrapSession } from "@/lib/api/session";
import { getSocket, onRealtime } from "@/lib/api/realtime";
import { api } from "@/lib/api";
import { useNest } from "@/lib/store";

/** Restores the API session on load and keeps the unread-notification badge live over the socket. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useNest((s) => s.hydrated);
  const userId = useNest((s) => s.user?.id);

  useEffect(() => {
    if (hydrated) void bootstrapSession();
  }, [hydrated]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api.notifications
      .unreadCount()
      .then((r) => !cancelled && useNest.setState({ unreadCount: Number(r?.count ?? r?.unread ?? r?.unreadCount ?? 0) }))
      .catch(() => {});
    if (!getSocket()) return;
    const offCount = onRealtime("notification:unread-count", (p) => {
      const n = typeof p === "number" ? p : (p.count ?? p.unread ?? p.unreadCount ?? 0);
      useNest.setState({ unreadCount: Number(n) });
    });
    const offNew = onRealtime("notification:new", (n) => {
      useNest.setState((s) => ({
        unreadCount: s.unreadCount + 1,
        notifications: [
          { id: n.id, text: n.body || n.title, read: false, at: n.createdAt, href: n.data?.url },
          ...s.notifications.filter((x) => x.id !== n.id),
        ],
      }));
    });
    return () => {
      cancelled = true;
      offCount();
      offNew();
    };
  }, [userId]);

  return <>{children}</>;
}
