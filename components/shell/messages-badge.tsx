"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { onRealtime } from "@/lib/api/realtime";
import { useNest } from "@/lib/store";

/**
 * Unread messages count on the sidebar's Messages item: GET /conversations/unread-count, then kept live by the
 * socket (`conversation:updated` carries `totalUnread`; `message:new` triggers a refetch).
 */
export function MessagesBadge() {
  const userId = useNest((s) => s.user?.id);
  const [count, setCount] = useState<{ userId: string; n: number } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fetchCount = () =>
      api.messaging
        .unreadCount()
        .then((r) => live && setCount({ userId, n: r.unread ?? r.count ?? 0 }))
        .catch(() => {});
    const refetchSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fetchCount, 400);
    };
    void fetchCount();
    const offs = [
      onRealtime("conversation:updated", (p) => {
        const total = (p as { totalUnread?: unknown }).totalUnread;
        if (typeof total === "number") setCount({ userId, n: total });
        else refetchSoon();
      }),
      onRealtime("message:new", refetchSoon),
    ];
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, [userId]);

  const n = count && count.userId === userId ? count.n : 0;
  if (!userId || n <= 0) return null;
  return (
    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}
