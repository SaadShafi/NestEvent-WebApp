"use client";

/**
 * Social data helpers shared by the feed, View Post, comments, profiles and friends screens.
 * The API is the source of truth; results are mirrored into the zustand store (`posts`,
 * `likedPosts`, `savedPosts`, `following`) so every screen showing a post stays in sync.
 */
import { useEffect } from "react";
import { create } from "zustand";
import { api, type Dto } from "@/lib/api";
import { eventFromApi, postFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { Post } from "@/lib/types";

export type FollowState = "following" | "requested" | "none";

/** Follow requests I sent to private accounts (the main store has no slot for them). */
export const useSocialExtra = create<{ requested: string[] }>()(() => ({ requested: [] }));

const withId = (list: string[], id: string, on: boolean) =>
  on ? (list.includes(id) ? list : [...list, id]) : list.includes(id) ? list.filter((x) => x !== id) : list;

const MAX_CACHED_POSTS = 300;

/** Map API posts, cache them in the store and sync the viewer's like / save / follow flags. */
export function ingestPosts(list: Dto.PostDto[]): Post[] {
  const posts = list.map(postFromApi);
  if (!list.length) return posts;
  const meId = useNest.getState().user?.id;
  useNest.setState((s) => {
    const byId = new Set(posts.map((p) => p.id));
    let likedPosts = s.likedPosts;
    let savedPosts = s.savedPosts;
    let following = s.following;
    for (const d of list) {
      const v = d.viewer ?? {};
      if (v.liked !== undefined) likedPosts = withId(likedPosts, d.id, !!v.liked);
      if (v.saved !== undefined) savedPosts = withId(savedPosts, d.id, !!v.saved);
      if (v.following !== undefined && d.author.id !== meId) following = withId(following, d.author.id, !!v.following);
    }
    return {
      posts: [...posts, ...s.posts.filter((p) => !byId.has(p.id))].slice(0, MAX_CACHED_POSTS),
      likedPosts,
      savedPosts,
      following,
    };
  });
  return posts;
}

export function patchPost(id: string, patch: Partial<Post> | ((p: Post) => Partial<Post>)) {
  useNest.setState((s) => ({
    posts: s.posts.map((p) => (p.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p)),
  }));
}

export function removePosts(match: (p: Post) => boolean) {
  useNest.setState((s) => ({ posts: s.posts.filter((p) => !match(p)) }));
}

function setLiked(id: string, on: boolean, count?: number) {
  useNest.setState((s) => {
    const was = s.likedPosts.includes(id);
    return {
      likedPosts: withId(s.likedPosts, id, on),
      posts: s.posts.map((p) =>
        p.id !== id ? p : { ...p, likes: count ?? (was === on ? p.likes : Math.max(0, p.likes + (on ? 1 : -1))) },
      ),
    };
  });
}

function setSaved(id: string, on: boolean, count?: number) {
  useNest.setState((s) => {
    const was = s.savedPosts.includes(id);
    return {
      savedPosts: withId(s.savedPosts, id, on),
      posts: s.posts.map((p) =>
        p.id !== id ? p : { ...p, saves: count ?? (was === on ? p.saves : Math.max(0, p.saves + (on ? 1 : -1))) },
      ),
    };
  });
}

/** Optimistic like / unlike; rolls back and rethrows on failure. */
export async function togglePostLike(postId: string) {
  const was = useNest.getState().likedPosts.includes(postId);
  setLiked(postId, !was);
  try {
    const r = was ? await api.social.unlike(postId) : await api.social.like(postId);
    if (r && typeof r.count === "number") setLiked(postId, r.active ?? !was, r.count);
    return !was;
  } catch (e) {
    setLiked(postId, was);
    throw e;
  }
}

/** Optimistic save / unsave; rolls back and rethrows on failure. Returns the new saved state. */
export async function togglePostSave(postId: string) {
  const was = useNest.getState().savedPosts.includes(postId);
  setSaved(postId, !was);
  try {
    const r = was ? await api.social.unsave(postId) : await api.social.save(postId);
    if (r && typeof r.count === "number") setSaved(postId, r.active ?? !was, r.count);
    return !was;
  } catch (e) {
    setSaved(postId, was);
    throw e;
  }
}

/** Record a share (best effort) and bump the counter. */
export function recordShare(postId: string) {
  patchPost(postId, (p) => ({ shares: p.shares + 1 }));
  api.social.share(postId).catch(() => patchPost(postId, (p) => ({ shares: Math.max(0, p.shares - 1) })));
}

export function setFollowState(userId: string, state: FollowState) {
  useNest.setState((s) => ({ following: withId(s.following, userId, state === "following") }));
  useSocialExtra.setState((s) => ({ requested: withId(s.requested, userId, state === "requested") }));
}

export function useFollowState(userId: string): FollowState {
  const following = useNest((s) => s.following.includes(userId));
  const requested = useSocialExtra((s) => s.requested.includes(userId));
  return following ? "following" : requested ? "requested" : "none";
}

export function currentFollowState(userId: string): FollowState {
  if (useNest.getState().following.includes(userId)) return "following";
  return useSocialExtra.getState().requested.includes(userId) ? "requested" : "none";
}

/**
 * Follow when not following; unfollow / cancel the request otherwise. Optimistic with rollback.
 * Private accounts answer `requested`.
 */
export async function toggleFollowUser(userId: string): Promise<Dto.FollowStateDto> {
  const current = currentFollowState(userId);
  setFollowState(userId, current === "none" ? "following" : "none");
  try {
    const r = current === "none" ? await api.social.followUser(userId) : await api.social.unfollowUser(userId);
    setFollowState(userId, r?.state ?? (current === "none" ? "following" : "none"));
    return r;
  } catch (e) {
    setFollowState(userId, current);
    throw e;
  }
}

/** Relationship of the caller to a user, from `PublicUserDto.relationship` or GET /users/:id/relationship. */
export function followStateFrom(rel: Record<string, unknown> | undefined | null): FollowState {
  if (!rel) return "none";
  const st = String(rel.state ?? rel.followState ?? rel.status ?? "").toLowerCase();
  if (st === "following" || st === "requested" || st === "none") return st;
  if (rel.following === true || rel.isFollowing === true) return "following";
  if (rel.requested === true || rel.followRequested === true || rel.pending === true) return "requested";
  return "none";
}

/** Hashtags in a caption: "#House #night_life" → ["house", "night_life"]. */
export function parseHashtags(text: string): string[] {
  const tags = Array.from(text.matchAll(/#([\p{L}\p{N}_]+)/gu), (m) => m[1].toLowerCase());
  return Array.from(new Set(tags)).slice(0, 30);
}

const eventLoads = new Set<string>();
/** Make sure an event referenced by a post is in the store (for the "Get Tickets" strip). */
export function useEnsureEvent(eventId: string | undefined) {
  const has = useNest((s) => (eventId ? s.events.some((e) => e.id === eventId) : true));
  useEffect(() => {
    if (!eventId || has || eventLoads.has(eventId)) return;
    eventLoads.add(eventId);
    api.events
      .get(eventId)
      .then((ev) => useNest.getState().upsertEvents([eventFromApi(ev)]))
      .catch(() => {
        /* private / removed event: no strip */
      });
  }, [eventId, has]);
}

/** Report reasons from GET /taxonomy/report_reason, with the documented defaults as a fallback. */
export const DEFAULT_REPORT_REASONS: Dto.TaxonomyItemDto[] = [
  { key: "nudity", label: "Nudity", sortOrder: 1 },
  { key: "offensive_language", label: "Offensive Language", sortOrder: 2 },
  { key: "someone_else", label: "Someone Else", sortOrder: 3 },
  { key: "other", label: "Other", sortOrder: 4 },
];
