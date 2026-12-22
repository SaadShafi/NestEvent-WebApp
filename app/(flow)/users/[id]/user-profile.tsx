"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Chip, PillTabs } from "@/components/ui/form";
import { IconDots, IconInstagram, IconPin, IconPlay, IconShare, IconSnapchat, IconVerified, IconX, IconYoutube } from "@/components/ui/icons";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { conversationFromApi, eventFromApi } from "@/lib/api/mappers";
import { compact } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { EventItem, SocialLinks } from "@/lib/types";
import { cn, copyText } from "@/lib/utils";
import { ReportModal } from "@/app/(app)/social/_components/report-modal";
import {
  followStateFrom,
  ingestPosts,
  setFollowState,
  toggleFollowUser,
  useFollowState,
} from "@/app/(app)/social/_components/social-api";

type Tab = "posts" | "events";
const POSTS_PAGE = 30;

interface Tile {
  postId: string;
  src: string;
  video: boolean;
  count: number;
}

const tileFrom = (p: Dto.PostDto): Tile | null => {
  const m = p.media[0];
  if (!m) return null;
  const video = m.type === "video";
  return { postId: p.id, src: video ? m.thumbnailUrl || m.url : m.url, video: video && !m.thumbnailUrl, count: p.stats?.views ?? p.stats?.likes ?? 0 };
};

type Load<T> = { id: string; status: "loading" } | { id: string; status: "ok"; data: T } | { id: string; status: "error"; error: string; code?: string };

/** Public profile of a Nest user (GET /users/:id), their posts, follow / message / report / block. */
export function UserProfile({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const meId = useNest((s) => s.user?.id);
  const isMe = !!meId && meId === id;

  const [profile, setProfile] = useState<Load<Dto.PublicUserDto>>({ id, status: "loading" });
  const view = profile.id === id ? profile : ({ id, status: "loading" } as const);
  const [followers, setFollowers] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.users
      .get(id)
      .then(async (u) => {
        let rel = u.relationship as Record<string, unknown> | undefined;
        if (!rel) rel = await api.social.relationship(id).catch(() => undefined);
        if (cancelled) return;
        setFollowState(id, followStateFrom(rel));
        setBlocked(rel?.blocked === true || rel?.blocking === true);
        setFollowers(u.stats?.followers ?? 0);
        setProfile({ id, status: "ok", data: u });
      })
      .catch(async (e) => {
        if (isApiError(e, "USER_NOT_FOUND") || isApiError(e, "NOT_FOUND")) {
          // the Search "Users" list can include promoters: /users/<org id> → organization profile
          const org = await api.organizations.get(id).catch(() => null);
          if (cancelled) return;
          if (org) {
            router.replace(`/organizations/${id}`);
            return;
          }
        }
        if (!cancelled) setProfile({ id, status: "error", error: errorMessage(e), code: isApiError(e) ? e.code : undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [id, router]);

  if (view.status === "loading") {
    return (
      <FlowPage title="Details" backHref="/search" width="md">
        <div className="grid min-h-[40vh] place-items-center">
          <Spinner />
        </div>
      </FlowPage>
    );
  }
  if (view.status === "error") {
    const notFound = view.code === "USER_NOT_FOUND" || view.code === "NOT_FOUND" || view.code === "INVALID_ID";
    return (
      <FlowPage title="Details" backHref="/search" width="md">
        <EmptyState title={notFound ? "User not found" : "Couldn't load profile"} sub={notFound ? undefined : view.error} action={<Button href="/search">Back to Search</Button>} />
      </FlowPage>
    );
  }

  return (
    <ProfileBody
      key={id}
      user={view.data}
      isMe={isMe}
      followers={followers ?? view.data.stats?.followers ?? 0}
      onFollowers={setFollowers}
      blocked={blocked}
      onBlocked={setBlocked}
      toast={toast}
    />
  );
}

function ProfileBody({
  user,
  isMe,
  followers,
  onFollowers,
  blocked,
  onBlocked,
  toast,
}: {
  user: Dto.PublicUserDto;
  isMe: boolean;
  followers: number;
  onFollowers: (n: number) => void;
  blocked: boolean;
  onBlocked: (b: boolean) => void;
  toast: ReturnType<typeof useToast>;
}) {
  const router = useRouter();
  const followState = useFollowState(user.id);
  const following = followState === "following";
  const [tab, setTab] = useState<Tab>("posts");
  const [followBusy, setFollowBusy] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const name = user.displayName || [user.firstName, user.lastName].filter(Boolean).join(" ") || "Nest user";
  const avatar = user.avatarType === "video" ? user.avatarPoster ?? user.avatar : user.avatar;
  const location = user.location?.city ?? user.location?.address;

  // GET /users/:id/posts (followers-only posts need following; private accounts may refuse)
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.social
      .userPosts(user.id, { page: 1, limit: POSTS_PAGE })
      .then((res) => {
        if (cancelled) return;
        ingestPosts(res.data);
        setTiles(res.data.map(tileFrom).filter((t): t is Tile => !!t));
        setHasMore(res.pagination?.totalPages != null ? 1 < res.pagination.totalPages : res.data.length >= POSTS_PAGE);
        setPage(1);
        setPostsError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setTiles([]);
        setPostsError(isApiError(e, "FOLLOWERS_ONLY") || e?.status === 403 ? "This account is private. Follow to see their posts." : errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, followState]);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu]);

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const next = page + 1;
    try {
      const res = await api.social.userPosts(user.id, { page: next, limit: POSTS_PAGE });
      ingestPosts(res.data);
      const more = res.data.map(tileFrom).filter((t): t is Tile => !!t);
      setTiles((t) => [...(t ?? []), ...more.filter((m) => !(t ?? []).some((x) => x.postId === m.postId))]);
      setPage(next);
      setHasMore(res.pagination?.totalPages != null ? next < res.pagination.totalPages : res.data.length >= POSTS_PAGE);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const follow = async () => {
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const r = await toggleFollowUser(user.id);
      if (typeof r?.followers === "number") onFollowers(r.followers);
      toast(r.state === "following" ? `Following ${name}` : r.state === "requested" ? `Follow request sent to ${name}` : `Unfollowed ${name}`, "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setFollowBusy(false);
    }
  };

  const message = async () => {
    if (messaging) return;
    setMessaging(true);
    try {
      const conv = conversationFromApi(await api.messaging.start(user.id));
      if (!conv.participantId) conv.participantId = user.id;
      if (!conv.avatar) conv.avatar = avatar;
      if (conv.name === "Nest user") conv.name = name;
      useNest.setState((s) => ({ conversations: [conv, ...s.conversations.filter((c) => c.id !== conv.id)] }));
      router.push(`/messages?c=${conv.id}`);
    } catch (e) {
      toast(errorMessage(e), "error");
      setMessaging(false);
    }
  };

  const toggleBlock = async () => {
    setMenu(false);
    if (!blocked && !window.confirm(`Block ${name}? You won't see each other's posts or messages.`)) return;
    try {
      if (blocked) await api.users.unblock(user.id);
      else await api.users.block(user.id);
      onBlocked(!blocked);
      if (!blocked) {
        setFollowState(user.id, "none");
        useNest.setState((s) => ({ posts: s.posts.filter((p) => p.authorId !== user.id) }));
      }
      toast(blocked ? `${name} unblocked` : `${name} blocked`, "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) {
        await nav.share({ title: name, url });
        return;
      }
    } catch {
      /* cancelled */
      return;
    }
    const ok = await copyText(url);
    toast(ok ? "Profile link copied" : "Could not copy link", ok ? "success" : "error");
  };

  const socials: { key: keyof SocialLinks; icon: React.ReactNode; base: string; bg: string }[] = [
    { key: "instagram", icon: <IconInstagram size={16} />, base: "https://instagram.com/", bg: "bg-[#2a1a2e]" },
    { key: "x", icon: <IconX size={14} />, base: "https://x.com/", bg: "bg-[#1a1a1a]" },
    { key: "youtube", icon: <IconYoutube size={16} />, base: "https://youtube.com/@", bg: "bg-[#e52d27] text-white" },
    { key: "snapchat", icon: <IconSnapchat size={16} />, base: "https://snapchat.com/add/", bg: "bg-[#fffc00] text-black" },
  ];
  const socialHref = (key: keyof SocialLinks, base: string) => {
    const v = user.socials?.[key];
    if (!v) return undefined;
    return /^https?:\/\//.test(v) ? v : `${base}${v.replace(/^@/, "")}`;
  };

  return (
    <FlowPage title="Details" backHref="/search" width="lg">
      <div className="flex flex-col gap-6">
        <div className="relative h-[260px] overflow-hidden rounded-[28px] bg-surface-2">
          <Image src={user.cover ?? "/images/posters/crowd.jpg"} alt="" fill sizes="900px" className="object-cover" priority />
        </div>

        <div className="flex flex-col gap-5 px-2 md:px-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar src={avatar} size={90} alt={name} className="ring-2 ring-white/20" />
              <div className="flex flex-col gap-1">
                <p className="flex items-center gap-2 text-[22px] font-semibold text-text">
                  {name}
                  {user.verified && <IconVerified size={20} className="text-accent" />}
                </p>
                {user.title && <p className="text-[14px] text-muted">{user.title}</p>}
                <div className="flex flex-wrap items-center gap-3">
                  {location && (
                    <span className="inline-flex items-center gap-1 text-[13px] text-muted">
                      <IconPin size={14} className="text-accent" />
                      {location}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-center">
              {socials.map((s) => {
                const href = socialHref(s.key, s.base);
                return href ? (
                  <a
                    key={s.key}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className={cn("grid h-9 w-9 place-items-center rounded-full text-text transition hover:brightness-125", s.bg)}
                    aria-label={s.key}
                  >
                    {s.icon}
                  </a>
                ) : null;
              })}
              <button type="button" onClick={share} className="grid h-9 w-9 place-items-center rounded-full bg-surface text-text transition hover:bg-surface-3" aria-label="Share profile">
                <IconShare size={16} />
              </button>
              {!isMe && (
                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenu((m) => !m)}
                    className="grid h-9 w-9 place-items-center rounded-full bg-surface text-text transition hover:bg-surface-3"
                    aria-label="More"
                  >
                    <IconDots size={16} />
                  </button>
                  {menu && (
                    <div className="absolute right-0 top-11 z-30 w-44 overflow-hidden rounded-[14px] border border-border bg-[#141414] p-1 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setMenu(false);
                          setReport(true);
                        }}
                        className="block w-full rounded-[10px] px-3 py-2 text-left text-sm text-danger hover:bg-surface"
                      >
                        Report
                      </button>
                      <button type="button" onClick={toggleBlock} className="block w-full rounded-[10px] px-3 py-2 text-left text-sm text-danger hover:bg-surface">
                        {blocked ? "Unblock" : "Block"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {user.bio && <p className="text-[14px] leading-relaxed text-muted">{user.bio}</p>}

          <div className="inline-flex w-full flex-wrap items-center gap-2 rounded-[22px] bg-surface-2 p-2 pl-3 sm:w-fit">
            <StatCell value={compact(user.stats?.posts ?? 0)} label="Posts" />
            <StatCell value={compact(followers)} label="Followers" />
            <StatCell value={compact(user.stats?.following ?? 0)} label="Followings" />
            {isMe ? (
              <Button size="md" href="/account/edit" className="min-w-[110px] sm:ml-3">
                Edit Profile
              </Button>
            ) : (
              <>
                {/* outline Follow button with an orange border (not the white outline variant) */}
                <button
                  type="button"
                  onClick={follow}
                  disabled={followBusy || blocked}
                  className={cn(
                    "inline-flex h-13 min-w-[110px] items-center justify-center rounded-full border border-accent px-7 text-[15px] font-semibold transition hover:bg-accent/10 disabled:opacity-60 sm:ml-3",
                    following || followState === "requested" ? "text-accent" : "text-text",
                  )}
                >
                  {following ? "Following" : followState === "requested" ? "Requested" : "Follow"}
                </button>
                <Button size="md" onClick={message} loading={messaging} disabled={blocked} className="min-w-[110px]">
                  Message
                </Button>
              </>
            )}
          </div>

          <PillTabs<Tab>
            size="md"
            tabs={[
              { value: "posts", label: "Posts" },
              { value: "events", label: "Events" },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === "posts" &&
            (blocked ? (
              <EmptyState title={`You blocked ${name}`} sub="Unblock to see their posts." />
            ) : tiles === null ? (
              <div className="grid min-h-[200px] place-items-center">
                <Spinner />
              </div>
            ) : tiles.length ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {tiles.map((t) => (
                    <button
                      key={t.postId}
                      type="button"
                      onClick={() => router.push(`/social/post/${t.postId}`)}
                      className="group relative aspect-[3/4] overflow-hidden rounded-[16px] bg-surface-2"
                      aria-label="Open post"
                    >
                      {t.video ? (
                        <video src={t.src} muted preload="metadata" playsInline className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105" />
                      ) : (
                        <Image src={t.src} alt="" fill sizes="300px" className="object-cover transition group-hover:scale-105" />
                      )}
                      <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 text-[16px] font-medium text-white drop-shadow">
                        <IconPlay size={18} /> {compact(t.count)}
                      </span>
                    </button>
                  ))}
                </div>
                {hasMore && (
                  <Button variant="white" onClick={loadMore} loading={loadingMore} className="mx-auto">
                    Load more
                  </Button>
                )}
              </>
            ) : (
              <EmptyState title={postsError ? "Posts unavailable" : "No posts yet"} sub={postsError ?? undefined} />
            ))}

          {tab === "events" &&
            (blocked ? (
              <EmptyState title={`You blocked ${name}`} sub="Unblock to see their events." />
            ) : (
              <JoinedEvents userId={user.id} name={name} isMe={isMe} />
            ))}
        </div>
      </div>

      <ReportModal
        post={null}
        target={{ type: "user", id: user.id, title: name, subtitle: user.title ?? user.bio, cover: avatar }}
        open={report}
        onClose={() => setReport(false)}
      />
    </FlowPage>
  );
}

type Scope = "upcoming" | "past";
const EVENTS_PAGE = 24;

/** UserEventCardDto → the EventItem the shared EventCard renders (not upserted: the card is a partial event). */
const cardToItem = (c: Dto.UserEventCardDto): EventItem =>
  eventFromApi({
    ...c,
    location: { city: c.city },
    ticketTypes: [],
    attendance: "ticketed",
    visibility: "public",
  } as unknown as Dto.EventDto);

/** "Joined Events": GET /users/:id/events?scope=upcoming|past (events the user holds a ticket / RSVP for). */
function JoinedEvents({ userId, name, isMe }: { userId: string; name: string; isMe: boolean }) {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>("upcoming");
  const [state, setState] = useState<{ key: string; items: EventItem[]; page: number; hasMore: boolean; error?: string; code?: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${userId}:${scope}`;
  const view = state?.key === key ? state : null;

  useEffect(() => {
    let cancelled = false;
    api.users
      .events(userId, { scope, page: 1, limit: EVENTS_PAGE })
      .then((res) => {
        if (cancelled) return;
        const total = res.pagination?.totalPages;
        setState({ key, items: res.data.map(cardToItem), page: 1, hasMore: total != null ? 1 < total : res.data.length >= EVENTS_PAGE });
      })
      .catch((e) => {
        if (!cancelled) setState({ key, items: [], page: 1, hasMore: false, error: errorMessage(e), code: isApiError(e) ? e.code : undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, scope, key]);

  const loadMore = async () => {
    if (!view || loadingMore) return;
    setLoadingMore(true);
    const next = view.page + 1;
    try {
      const res = await api.users.events(userId, { scope, page: next, limit: EVENTS_PAGE });
      const total = res.pagination?.totalPages;
      setState((s) =>
        s && s.key === key
          ? {
              ...s,
              items: [...s.items, ...res.data.map(cardToItem).filter((m) => !s.items.some((x) => x.id === m.id))],
              page: next,
              hasMore: total != null ? next < total : res.data.length >= EVENTS_PAGE,
            }
          : s,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const emptyCopy = () => {
    if (view?.code === "ATTENDANCE_HIDDEN") return { title: "Events hidden", sub: `${name} keeps the events they attend private.` };
    if (view?.code === "PRIVATE_ACCOUNT") return { title: "This account is private", sub: `Follow ${name} to see the events they attend.` };
    if (view?.error) return { title: "Events unavailable", sub: view.error };
    return scope === "upcoming"
      ? { title: "No upcoming events", sub: isMe ? "Events you get tickets for show up here." : `${name} isn't going to any upcoming events yet.` }
      : { title: "No past events", sub: isMe ? "Events you attended show up here." : `${name} hasn't attended any events yet.` };
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-2">
        <Chip active={scope === "upcoming"} onClick={() => setScope("upcoming")}>
          Upcoming
        </Chip>
        <Chip active={scope === "past"} onClick={() => setScope("past")}>
          Past
        </Chip>
      </div>
      {!view ? (
        <div className="grid min-h-[200px] place-items-center">
          <Spinner />
        </div>
      ) : view.items.length ? (
        <>
          <div className="flex flex-wrap gap-6">
            {view.items.map((e) => (
              <EventCard key={e.id} event={e} href={`/events/${e.id}`} compact />
            ))}
          </div>
          {view.hasMore && (
            <Button variant="white" onClick={loadMore} loading={loadingMore} className="mx-auto">
              Load more
            </Button>
          )}
        </>
      ) : (
        <EmptyState {...emptyCopy()} action={!view.error ? <Button href="/dashboard">Explore events</Button> : undefined} />
      )}
    </div>
  );
}

function StatCell({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex min-w-[64px] flex-col items-center px-2">
      <span className="text-[18px] font-semibold text-text">{value}</span>
      <span className="text-[12px] text-muted">{label}</span>
    </div>
  );
}
