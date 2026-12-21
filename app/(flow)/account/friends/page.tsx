"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, type Dto, type Paged } from "@/lib/api";
import { compact } from "@/lib/data";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  followStateFrom,
  setFollowState,
  toggleFollowUser,
  useSocialExtra,
} from "@/app/(app)/social/_components/social-api";

type Tab = "followers" | "following" | "requests";

const TABS: { value: Tab; label: string }[] = [
  { value: "followers", label: "Followers" },
  { value: "following", label: "Following" },
  { value: "requests", label: "Follow Requests" },
];
const PAGE_SIZE = 30;

export default function FriendsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-dim">Loading…</div>}>
      <Friends />
    </Suspense>
  );
}

/** One row: a follower, a followed user, or a pending request (`reqId`). */
interface Row {
  key: string;
  userId: string;
  reqId: string;
  name: string;
  avatar?: string;
}

interface ListState {
  key: string;
  rows: Row[];
  page: number;
  hasMore: boolean;
  total: number;
  error?: string;
}

const userName = (u: Dto.PublicUserDto) => u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user";
const toRow = (r: Dto.FollowRequestDto): Row => ({
  key: r.id ?? r.user.id,
  userId: r.user?.id ?? r.id,
  reqId: r.id,
  name: r.user ? userName(r.user) : "Nest user",
  avatar: r.user?.avatarType === "video" ? r.user.avatarPoster ?? r.user.avatar : r.user?.avatar,
});

function fetchTab(tab: Tab, meId: string, page: number): Promise<Paged<Dto.FollowRequestDto>> {
  const q = { page, limit: PAGE_SIZE };
  if (tab === "followers") return api.social.followers(meId, q);
  if (tab === "following") return api.social.following(meId, q);
  return api.social.requests(q);
}

function Friends() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const raw = params.get("tab");
  const tab: Tab = raw === "following" || raw === "requests" ? raw : "followers";

  const user = useNest((s) => s.user);
  const meId = user?.id;
  const following = useNest((s) => s.following);
  const requested = useSocialExtra((s) => s.requested);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [requestCount, setRequestCount] = useState(0);

  const setTab = (t: Tab) => router.replace(`/account/friends?tab=${t}`);

  // GET /users/:me/followers | /users/:me/following | /follows/requests
  const key = `${tab}|${meId ?? ""}`;
  const [data, setData] = useState<ListState | null>(null);
  const list = data?.key === key ? data : null;

  const sync = (tabName: Tab, res: Paged<Dto.FollowRequestDto>) => {
    for (const r of res.data) {
      if (!r.user) continue;
      if (tabName === "following") setFollowState(r.user.id, "following");
      else if (tabName === "followers" && r.user.relationship) setFollowState(r.user.id, followStateFrom(r.user.relationship));
    }
    if (tabName === "requests") setRequestCount(res.pagination?.total ?? res.data.length);
  };

  useEffect(() => {
    if (!meId) return;
    let cancelled = false;
    fetchTab(tab, meId, 1)
      .then((res) => {
        if (cancelled) return;
        sync(tab, res);
        const p = res.pagination ?? {};
        setData({
          key,
          rows: res.data.map(toRow),
          page: 1,
          hasMore: p.totalPages != null ? 1 < p.totalPages : res.data.length >= PAGE_SIZE,
          total: p.total ?? res.data.length,
        });
      })
      .catch((e) => !cancelled && setData({ key, rows: [], page: 1, hasMore: false, total: 0, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [tab, meId, key]);

  // Pending-request badge, and who I follow (for the Follow / Following buttons on the Followers tab).
  useEffect(() => {
    if (!meId) return;
    let cancelled = false;
    api.social
      .requests({ page: 1, limit: 1 })
      .then((res) => !cancelled && setRequestCount(res.pagination?.total ?? res.data.length))
      .catch(() => {});
    api.social
      .following(meId, { page: 1, limit: 100 })
      .then((res) => {
        if (cancelled) return;
        for (const r of res.data) if (r.user) setFollowState(r.user.id, "following");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [meId]);

  const loadMore = async () => {
    if (!list || !meId || loadingMore) return;
    setLoadingMore(true);
    const page = list.page + 1;
    try {
      const res = await fetchTab(tab, meId, page);
      sync(tab, res);
      const p = res.pagination ?? {};
      setData((d) =>
        d && d.key === key
          ? {
              ...d,
              page,
              hasMore: p.totalPages != null ? page < p.totalPages : res.data.length >= PAGE_SIZE,
              rows: [...d.rows, ...res.data.map(toRow).filter((r) => !d.rows.some((x) => x.key === r.key))],
            }
          : d,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const dropRow = (rowKey: string) =>
    setData((d) => (d ? { ...d, rows: d.rows.filter((r) => r.key !== rowKey), total: Math.max(0, d.total - 1) } : d));

  const run = async (row: Row, fn: () => Promise<void>) => {
    if (busy[row.key]) return;
    setBusy((b) => ({ ...b, [row.key]: true }));
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy((b) => ({ ...b, [row.key]: false }));
    }
  };

  const onFollowToggle = (p: Row) =>
    run(p, async () => {
      if (tab === "following") {
        await api.social.unfollowUser(p.userId);
        setFollowState(p.userId, "none");
        dropRow(p.key);
        toast(`Unfollowed ${p.name}`, "success");
        return;
      }
      const r = await toggleFollowUser(p.userId);
      toast(r.state === "following" ? `Following ${p.name}` : r.state === "requested" ? `Follow request sent to ${p.name}` : `Unfollowed ${p.name}`, "success");
    });

  const onRemove = (p: Row) =>
    run(p, async () => {
      await api.social.removeFollower(p.userId);
      dropRow(p.key);
      toast(`${p.name} removed from followers`, "success");
    });

  const onAccept = (p: Row) =>
    run(p, async () => {
      await api.social.acceptRequest(p.reqId);
      dropRow(p.key);
      setRequestCount((n) => Math.max(0, n - 1));
      toast(`${p.name} is now following you`, "success");
    });

  const onDecline = (p: Row) =>
    run(p, async () => {
      await api.social.declineRequest(p.reqId);
      dropRow(p.key);
      setRequestCount((n) => Math.max(0, n - 1));
      toast("Request declined", "info");
    });

  const rows = list?.rows ?? [];
  const requestsBadge = tab === "requests" && list ? list.total : requestCount;
  const stats = user?.stats;
  const count =
    tab === "followers"
      ? compact(list ? list.total : stats?.followers ?? 0)
      : tab === "following"
        ? compact(list ? list.total : stats?.followings ?? 0)
        : String(requestsBadge);
  const countLabel = tab === "followers" ? "All Followers" : tab === "following" ? "All Following" : "Pending Requests";

  // Full-page screen (no sidebar / top bar), per Figma.
  return (
    <FlowPage title="Back" backHref="/account" width="lg">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 md:gap-6">
          {TABS.map((t) => {
            const active = t.value === tab;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => setTab(t.value)}
                className={cn(
                  "rounded-full transition",
                  active
                    ? "h-12 border border-border bg-surface-2 px-5 text-[18px] font-semibold text-text shadow-[0_8px_30px_rgba(0,0,0,0.5)] sm:h-16 sm:px-8 sm:text-[26px]"
                    : "px-3 text-[16px] text-text hover:text-accent sm:px-4 sm:text-[22px]",
                )}
              >
                {t.label}
                {t.value === "requests" && requestsBadge > 0 && !active && (
                  <span className="ml-2 inline-grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 align-middle text-xs font-semibold text-white">{requestsBadge}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-8 px-1 leading-tight sm:mt-10 sm:px-3">
          <p className="text-[28px] font-semibold text-text sm:text-[34px]">{count}</p>
          <p className="text-[20px] font-semibold text-text sm:text-[24px]">{countLabel}</p>
        </div>

        <div className="mt-6 max-w-[640px]">
          {!list ? (
            <div className="grid min-h-[200px] place-items-center">
              <Spinner />
            </div>
          ) : list.error && rows.length === 0 ? (
            <EmptyState title="Couldn't load this list" sub={list.error} />
          ) : rows.length === 0 ? (
            <EmptyState title={tab === "requests" ? "No pending requests" : tab === "following" ? "You are not following anyone yet" : "No followers yet"} />
          ) : (
            rows.map((p) => {
              const isFollowing = following.includes(p.userId);
              const isRequested = requested.includes(p.userId);
              const isBusy = !!busy[p.key];
              return (
                <div key={p.key} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border py-4 last:border-0 sm:flex-nowrap sm:gap-7 sm:py-5 sm:pl-3">
                  <Avatar src={p.avatar} alt={p.name} size={64} className="sm:!h-20 sm:!w-20" />
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-5">
                    <span className="max-w-full truncate text-[17px] font-semibold text-text sm:text-[20px]">{p.name}</span>
                    {tab !== "requests" && (
                      <button
                        type="button"
                        onClick={() => onFollowToggle(p)}
                        disabled={isBusy}
                        className="shrink-0 text-[15px] font-semibold text-accent hover:brightness-110 disabled:opacity-60 sm:text-[18px]"
                      >
                        {tab === "following" ? "Unfollow" : isFollowing ? "Following" : isRequested ? "Requested" : "Follow"}
                      </button>
                    )}
                  </div>
                  {tab === "followers" && (
                    <button
                      type="button"
                      onClick={() => onRemove(p)}
                      disabled={isBusy}
                      className="h-10 shrink-0 rounded-full bg-surface px-5 text-[15px] text-text transition hover:bg-surface-3 sm:h-12 sm:px-7 sm:text-[17px]"
                    >
                      Remove
                    </button>
                  )}
                  {tab === "requests" && (
                    <div className="flex w-full shrink-0 items-center gap-3 sm:w-auto">
                      <button
                        type="button"
                        onClick={() => onAccept(p)}
                        disabled={isBusy}
                        className="h-11 flex-1 rounded-full bg-accent-gradient px-6 text-[15px] font-semibold text-white hover:brightness-110 sm:h-12 sm:flex-none sm:px-7 sm:text-[16px]"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecline(p)}
                        disabled={isBusy}
                        className="h-11 flex-1 rounded-full bg-surface px-6 text-[15px] text-text hover:bg-surface-3 sm:h-12 sm:flex-none sm:px-7 sm:text-[16px]"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
          {list && list.hasMore && rows.length > 0 && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="mx-auto mt-4 flex items-center gap-2 text-[15px] font-semibold text-text hover:text-accent disabled:opacity-60"
            >
              {loadingMore && <Spinner className="h-4 w-4" />}
              Load more
            </button>
          )}
        </div>
      </div>
    </FlowPage>
  );
}
