"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { EventCard } from "@/components/ui/event-card";
import { IconHeart, IconPlay, IconVerified } from "@/components/ui/icons";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, type Dto, type Paged } from "@/lib/api";
import { compact } from "@/lib/data";
import { ingestEvents } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "events" | "posts" | "organizations";

const TABS: { value: Tab; label: string }[] = [
  { value: "events", label: "Saved Events" },
  { value: "posts", label: "Saved Posts" },
  { value: "organizations", label: "Organizations" },
];
const PAGE_SIZE = 24;

type Item = { kind: "event"; event: EventItem } | { kind: "post"; post: Dto.PostDto } | { kind: "org"; org: Dto.OrganizationDto };

interface ListState {
  tab: Tab;
  items: Item[];
  page: number;
  hasMore: boolean;
  error?: string;
}

const itemKey = (i: Item) => (i.kind === "event" ? i.event.id : i.kind === "post" ? i.post.id : i.org.id);

/** GET /users/me/favorites | /posts/saved | /follows/organizations → rows for the tab. */
async function fetchTab(tab: Tab, page: number): Promise<{ items: Item[]; res: Paged<unknown> }> {
  const q = { page, limit: PAGE_SIZE };
  if (tab === "events") {
    const res = await api.social.favorites(q);
    const events = ingestEvents(res.data);
    // everything in this list is a favorite, whatever `viewer` says
    useNest.setState((s) => ({ favorites: [...new Set([...s.favorites, ...events.map((e) => e.id)])] }));
    return { items: events.map((event) => ({ kind: "event", event })), res };
  }
  if (tab === "posts") {
    const res = await api.social.saved(q);
    return { items: res.data.map((post) => ({ kind: "post", post })), res };
  }
  const res = await api.social.followedOrgs(q);
  return { items: res.data.map((org) => ({ kind: "org", org })), res };
}

const hasMoreOf = (res: Paged<unknown>, page: number) =>
  res.pagination?.totalPages != null ? page < res.pagination.totalPages : res.data.length >= PAGE_SIZE;

export default function SavedPage() {
  return (
    <Suspense fallback={<div className="p-6 text-dim">Loading…</div>}>
      <Saved />
    </Suspense>
  );
}

function Saved() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const raw = params.get("tab");
  const tab: Tab = raw === "posts" || raw === "organizations" ? raw : "events";
  const setTab = (t: Tab) => router.replace(`/account/saved?tab=${t}`);
  const signedIn = useNest((s) => !!s.user);
  const favorites = useNest((s) => s.favorites);

  const [data, setData] = useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const list = data?.tab === tab ? data : null;

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    fetchTab(tab, 1)
      .then(({ items, res }) => !cancelled && setData({ tab, items, page: 1, hasMore: hasMoreOf(res, 1) }))
      .catch((e) => !cancelled && setData({ tab, items: [], page: 1, hasMore: false, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [tab, signedIn]);

  const loadMore = async () => {
    if (!list || loadingMore) return;
    setLoadingMore(true);
    const page = list.page + 1;
    try {
      const { items, res } = await fetchTab(tab, page);
      setData((d) =>
        d && d.tab === tab
          ? { ...d, page, hasMore: hasMoreOf(res, page), items: [...d.items, ...items.filter((i) => !d.items.some((x) => itemKey(x) === itemKey(i)))] }
          : d,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  // an event un-hearted from its card leaves the list
  const items = (list?.items ?? []).filter((i) => i.kind !== "event" || favorites.includes(i.event.id));

  const empty: Record<Tab, { title: string; sub: string }> = {
    events: { title: "No saved events", sub: "Tap the heart on an event to save it here." },
    posts: { title: "No saved posts", sub: "Posts you bookmark in the social feed show up here." },
    organizations: { title: "Not following any organizations", sub: "Follow organizers to hear about their new events." },
  };

  return (
    <FlowPage title="Back" backHref="/account" width="xl">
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
              </button>
            );
          })}
        </div>

        <div className="mt-8">
          {!list ? (
            <div className="grid min-h-[200px] place-items-center">
              <Spinner />
            </div>
          ) : list.error && items.length === 0 ? (
            <EmptyState title="Couldn't load this list" sub={list.error} />
          ) : items.length === 0 ? (
            <EmptyState title={empty[tab].title} sub={empty[tab].sub} />
          ) : tab === "events" ? (
            <div className="flex flex-wrap gap-5">
              {items.map((i) => i.kind === "event" && <EventCard key={i.event.id} event={i.event} />)}
            </div>
          ) : tab === "posts" ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((i) => i.kind === "post" && <PostTile key={i.post.id} post={i.post} />)}
            </div>
          ) : (
            <div className="max-w-[640px]">{items.map((i) => i.kind === "org" && <OrgRow key={i.org.id} org={i.org} />)}</div>
          )}
          {list && list.hasMore && items.length > 0 && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="mx-auto mt-6 flex items-center gap-2 text-[15px] font-semibold text-text hover:text-accent disabled:opacity-60"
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

function PostTile({ post }: { post: Dto.PostDto }) {
  const m = post.media[0];
  const thumb = m?.type === "video" ? m.thumbnailUrl : m?.url;
  const author = post.author?.name ?? "";
  return (
    <Link href={`/social/post/${post.id}`} className="group relative aspect-[3/4] overflow-hidden rounded-[24px] bg-surface-2">
      {thumb ? (
        <Image src={thumb} alt="" fill sizes="320px" className="object-cover transition duration-300 group-hover:scale-105" unoptimized={thumb.startsWith("/uploads")} />
      ) : m?.type === "video" ? (
        <video src={m.url} className="absolute inset-0 h-full w-full object-cover" muted />
      ) : (
        <p className="absolute inset-0 line-clamp-6 p-4 text-sm text-muted">{post.caption}</p>
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/70" />
      <span className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 text-white drop-shadow">
        <span className="truncate text-[13px] font-medium">{author}</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px]">
          {m?.type === "video" ? <IconPlay size={15} /> : <IconHeart size={14} />}
          {compact(post.stats?.likes ?? 0)}
        </span>
      </span>
    </Link>
  );
}

function OrgRow({ org }: { org: Dto.OrganizationDto }) {
  return (
    <Link
      href={`/organizations/${org.id}`}
      className="flex items-center gap-4 border-b border-border py-4 transition last:border-0 hover:opacity-85 sm:gap-6 sm:py-5 sm:pl-3"
    >
      <Avatar src={org.logo} alt={org.name} size={64} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 truncate text-[17px] font-semibold text-text sm:text-[20px]">
          <span className="truncate">{org.name}</span>
          {org.verified && <IconVerified size={18} className="shrink-0 text-accent" />}
        </span>
        <span className="text-sm text-muted">
          {compact(org.stats?.followers ?? 0)} followers
          {org.location?.city ? ` · ${org.location.city}` : ""}
        </span>
      </span>
      <span className="shrink-0 text-[15px] font-semibold text-accent">View →</span>
    </Link>
  );
}
