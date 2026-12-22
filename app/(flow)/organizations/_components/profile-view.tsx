"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { conversationFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { EventItem, SocialLinks } from "@/lib/types";
import { cn, copyText } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { PillTabs } from "@/components/ui/form";
import { IconInstagram, IconPin, IconShare, IconSnapchat, IconVerified, IconX, IconYoutube } from "@/components/ui/icons";
import { Avatar, EmptyState, Stars } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { FollowersModal } from "./followers-modal";

export interface ProfileData {
  id: string;
  name: string;
  avatar?: string;
  cover?: string;
  verified?: boolean;
  title?: string;
  location?: string;
  rating?: number;
  bio?: string;
  stats: { posts: number; followers: string; followings: number };
  /** Posts tab tiles: the organization's posts (open the post), else images from its events (open the event). */
  gallery: { src: string; eventId?: string; postId?: string; video?: boolean }[];
  social?: SocialLinks;
  /** User id that Message starts a conversation with (the organization's owner). */
  messageUserId?: string;
}

type Tab = "posts" | "events";

export function ProfileView({
  profile,
  events,
  following,
  onToggleFollow,
  backTitle = "Details",
  backHref = "/search",
}: {
  profile: ProfileData;
  events: EventItem[];
  following: boolean;
  /** Follow / unfollow on the API; resolves to the new state. */
  onToggleFollow: () => Promise<boolean>;
  backTitle?: string;
  backHref?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const meId = useNest((s) => s.user?.id);
  const [tab, setTab] = useState<Tab>("posts");
  const [followBusy, setFollowBusy] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [followersOpen, setFollowersOpen] = useState(false);

  // Post tiles open the post; event-image tiles (no posts yet) open the event.
  const openTile = (g: ProfileData["gallery"][number]) => {
    if (g.postId) router.push(`/social/post/${g.postId}`);
    else if (g.eventId) router.push(`/events/${g.eventId}`);
  };

  const follow = async () => {
    if (!signedIn) return toast(`Sign in to follow ${profile.name}`, "info");
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const now = await onToggleFollow();
      toast(now ? `Following ${profile.name}` : `Unfollowed ${profile.name}`, "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setFollowBusy(false);
    }
  };

  const message = async () => {
    if (!signedIn) return toast(`Sign in to message ${profile.name}`, "info");
    if (!profile.messageUserId || messaging) return;
    setMessaging(true);
    try {
      const conv = conversationFromApi(await api.messaging.start(profile.messageUserId));
      if (!conv.participantId) conv.participantId = profile.messageUserId;
      if (!conv.avatar) conv.avatar = profile.avatar;
      if (conv.name === "Nest user") conv.name = profile.name;
      useNest.setState((s) => ({ conversations: [conv, ...s.conversations.filter((c) => c.id !== conv.id)] }));
      router.push(`/messages?c=${conv.id}`);
    } catch (e) {
      toast(errorMessage(e), "error");
      setMessaging(false);
    }
  };

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    try {
      if (nav.share) {
        await nav.share({ title: profile.name, url });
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
    const v = profile.social?.[key];
    if (!v) return undefined;
    return /^https?:\/\//.test(v) ? v : `${base}${v.replace(/^@/, "")}`;
  };

  return (
    <FlowPage title={backTitle} backHref={backHref} width="lg">
      <div className="flex flex-col gap-6">
        <div className="relative h-[260px] overflow-hidden rounded-[28px] bg-surface-2">
          <Image src={profile.cover ?? "/images/posters/crowd.jpg"} alt="" fill sizes="900px" className="object-cover" priority />
        </div>

        <div className="flex flex-col gap-5 px-2 md:px-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar src={profile.avatar} size={90} alt={profile.name} className="ring-2 ring-white/20" />
              <div className="flex flex-col gap-1">
                <p className="flex items-center gap-2 text-[22px] font-semibold text-text">
                  {profile.name}
                  {profile.verified && <IconVerified size={20} className="text-accent" />}
                </p>
                {profile.title && <p className="text-[14px] text-muted">{profile.title}</p>}
                <div className="flex flex-wrap items-center gap-3">
                  {profile.location && (
                    <span className="inline-flex items-center gap-1 text-[13px] text-muted">
                      <IconPin size={14} className="text-accent" />
                      {profile.location}
                    </span>
                  )}
                  {profile.rating != null && <Stars value={profile.rating} />}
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
            </div>
          </div>

          {profile.bio && <p className="text-[14px] leading-relaxed text-muted">{profile.bio}</p>}

          <div className="inline-flex w-full flex-wrap items-center gap-2 rounded-[22px] bg-surface-2 p-2 pl-3 sm:w-fit">
            <StatCell value={String(profile.stats.posts)} label="Posts" />
            <StatCell value={profile.stats.followers} label="Followers" onClick={() => setFollowersOpen(true)} />
            <StatCell value={String(profile.stats.followings)} label="Followings" />
            {/* outline Follow button with an orange border (not the white outline variant) */}
            <button
              type="button"
              onClick={follow}
              disabled={followBusy}
              className={cn(
                "inline-flex h-13 min-w-[110px] items-center justify-center rounded-full border border-accent px-7 text-[15px] font-semibold transition hover:bg-accent/10 disabled:opacity-60 sm:ml-3",
                following ? "text-accent" : "text-text",
              )}
            >
              {following ? "Following" : "Follow"}
            </button>
            {profile.messageUserId !== meId && (
              <Button size="md" onClick={message} loading={messaging} disabled={!profile.messageUserId} className="min-w-[110px]">
                Message
              </Button>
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
            (profile.gallery.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {profile.gallery.map((g, i) => (
                  <button
                    key={`${g.src}-${i}`}
                    type="button"
                    onClick={() => openTile(g)}
                    className="group relative aspect-[3/4] overflow-hidden rounded-[16px] bg-surface-2"
                    aria-label={g.postId ? "Open post" : "Open event"}
                  >
                    {g.video ? (
                      <video src={g.src} muted preload="metadata" playsInline className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105" />
                    ) : (
                      <Image src={g.src} alt="" fill sizes="300px" className="object-cover transition group-hover:scale-105" />
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState title="No posts yet" />
            ))}

          {tab === "events" &&
            (events.length ? (
              <div className="flex flex-wrap gap-6">
                {events.map((e) => (
                  <EventCard key={e.id} event={e} compact />
                ))}
              </div>
            ) : (
              <EmptyState title="No events yet" sub={`${profile.name} hasn't published any events.`} action={<Button href="/dashboard">Explore events</Button>} />
            ))}
        </div>
      </div>

      <FollowersModal orgId={profile.id} name={profile.name} open={followersOpen} onClose={() => setFollowersOpen(false)} />
    </FlowPage>
  );
}

function StatCell({ value, label, onClick }: { value: string; label: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="text-[18px] font-semibold text-text">{value}</span>
      <span className="text-[12px] text-muted">{label}</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="flex min-w-[64px] flex-col items-center rounded-[14px] px-2 transition hover:bg-surface">
      {inner}
    </button>
  ) : (
    <div className="flex min-w-[64px] flex-col items-center px-2">{inner}</div>
  );
}
