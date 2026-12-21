"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PillTabs } from "@/components/ui/form";
import { PageTitle, EmptyState, Spinner } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { useNest } from "@/lib/store";
import type { Post } from "@/lib/types";
import { ReportModal } from "./_components/report-modal";
import { Reel } from "./_components/reel";
import { ingestPosts } from "./_components/social-api";

const PAGE_SIZE = 10;

type Tab = "following" | "foryou";

/**
 * Social = vertical reels viewer. One post fills the viewer; mouse wheel,
 * trackpad, touch, arrow keys and the side chevrons move one reel at a time
 * (CSS scroll-snap). Videos autoplay only while visible.
 */
export default function SocialPage() {
  const [tab, setTab] = useState<Tab>("following");
  const posts = useNest((s) => s.posts);
  const userId = useNest((s) => s.user?.id);
  const [report, setReport] = useState<Post | null>(null);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // GET /posts/feed?tab= (cursor). The page keeps the ids in feed order; the posts live in the store
  // so likes / saves / edits made anywhere show up here.
  const [ids, setIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const more = useRef<{ tab: Tab; cursor: string | null; busy: boolean }>({ tab, cursor: null, busy: false });
  const toast = useToast();

  /** First page of a tab (state is reset by the caller before). */
  const load = useCallback((which: Tab) => {
    const g = ++gen.current;
    more.current = { tab: which, cursor: null, busy: true };
    return api.social
      .feed({ tab: which, limit: PAGE_SIZE })
      .then((res) => {
        if (g !== gen.current) return;
        const next = res.pagination?.nextCursor ?? null;
        more.current = { tab: which, cursor: next, busy: false };
        setIds(ingestPosts(res.data).map((p) => p.id));
        setCursor(next);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        if (g !== gen.current) return;
        more.current.busy = false;
        setIds([]);
        setCursor(null);
        setError(errorMessage(e));
        setLoading(false);
      });
  }, []);

  /** Next page (cursor), when the viewer gets near the end. */
  const loadMore = useCallback(async () => {
    const m = more.current;
    if (!m.cursor || m.busy) return;
    m.busy = true;
    const g = gen.current;
    try {
      const res = await api.social.feed({ tab: m.tab, cursor: m.cursor, limit: PAGE_SIZE });
      if (g !== gen.current) return;
      const next = res.pagination?.nextCursor ?? null;
      const got = ingestPosts(res.data).map((p) => p.id);
      m.cursor = next;
      setIds((prev) => [...prev, ...got.filter((id) => !prev.includes(id))]);
      setCursor(next);
    } catch (e) {
      if (g === gen.current) toast(errorMessage(e), "error");
    } finally {
      m.busy = false;
    }
  }, [toast]);

  useEffect(() => {
    void load(tab);
  }, [tab, userId, load]);

  const reload = () => {
    setLoading(true);
    setError(null);
    void load(tab);
  };

  const feed = useMemo(() => {
    const byId = new Map(posts.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((p): p is Post => !!p);
  }, [ids, posts]);

  // Track which reel is in view (and fetch the next page near the end).
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reel]"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.6) {
            const i = Number((e.target as HTMLElement).dataset.reel);
            setActive(i);
            if (i >= items.length - 3) void loadMore();
          }
        }
      },
      { root, threshold: [0.6] },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [feed, loadMore]);

  // Reset to the first reel whenever the feed changes (tab switch).
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  const goTo = useCallback(
    (i: number) => {
      const root = scrollerRef.current;
      if (!root) return;
      const idx = Math.max(0, Math.min(feed.length - 1, i));
      const el = root.querySelector<HTMLElement>(`[data-reel="${idx}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [feed.length],
  );

  // Keyboard navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "j") {
        e.preventDefault();
        goTo(active + 1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "k") {
        e.preventDefault();
        goTo(active - 1);
      } else if (e.key === "m") {
        setMuted((m) => !m);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, goTo]);

  return (
    <div className="relative">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <PageTitle className="lg:w-[200px] lg:shrink-0">Social</PageTitle>
        <div className="flex min-w-0 flex-1 justify-center lg:pr-[200px]">
          <PillTabs<Tab>
            className="w-full max-w-[460px]"
            tabs={[
              { value: "following", label: "Following" },
              { value: "foryou", label: "For You" },
            ]}
            value={tab}
            onChange={(v) => {
              if (v === tab) return;
              setTab(v);
              setActive(0);
              setIds([]);
              setCursor(null);
              setError(null);
              setLoading(true);
            }}
          />
        </div>
      </div>

      {feed.length === 0 && loading ? (
        <div className="mt-16 grid place-items-center">
          <Spinner />
        </div>
      ) : feed.length === 0 && error ? (
        <div className="mt-8">
          <EmptyState title="Couldn't load posts" sub={error} action={<Button onClick={reload}>Try again</Button>} />
        </div>
      ) : feed.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No posts yet"
            sub={tab === "following" ? "Follow people to see their posts here." : "Be the first to share a moment."}
            action={<Button href="/social/create-post">Create Post</Button>}
          />
        </div>
      ) : (
        <div className="relative mx-auto mt-6 flex w-full max-w-[560px] items-stretch justify-center gap-4">
          <div
            ref={scrollerRef}
            className="no-scrollbar h-[calc(100vh-var(--topbar-h)-150px)] min-h-[560px] w-full max-w-[480px] snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-[16px] bg-black [overflow-anchor:none]"
            aria-label="Reels"
          >
            {feed.map((p, i) => (
              <Reel
                key={p.id}
                index={i}
                post={p}
                isActive={i === active}
                muted={muted}
                onToggleMute={() => setMuted((m) => !m)}
                onReport={() => setReport(p)}
              />
            ))}
            {cursor && (
              <div className="grid h-24 place-items-center">
                <Spinner />
              </div>
            )}
          </div>
        </div>
      )}

      <ReportModal post={report} open={!!report} onClose={() => setReport(null)} />
    </div>
  );
}
