"use client";

import { useEffect, useRef, useState } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { IconClose, IconHeart, IconSend, IconSmile } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, isApiError, type Dto, type Pagination } from "@/lib/api";
import { commentFromApi } from "@/lib/api/mappers";
import { compact } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { Comment } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { ingestPosts, patchPost } from "@/app/(app)/social/_components/social-api";

const EMOJIS = ["😀", "😂", "🔥", "❤️", "🙌", "👏", "🎉", "😍", "🤩", "👀", "💯", "🙏", "😎", "🥳", "✨", "🧡"];
const PAGE_SIZE = 20;

type Sort = "best" | "newest";
type Item = Omit<Comment, "replies"> & { replyCount: number; liked: boolean; replies?: Item[] };

const toItem = (c: Dto.CommentDto): Item => ({ ...commentFromApi(c), replies: undefined });
const morePages = (p: Pagination | undefined, got: number, page: number) =>
  p?.totalPages != null ? page < p.totalPages : p?.total != null ? page * PAGE_SIZE < p.total : got >= PAGE_SIZE;

interface ListState {
  key: string;
  items: Item[];
  page: number;
  hasMore: boolean;
  error?: string;
}

export function CommentsClient({ id }: { id: string }) {
  const post = useNest((s) => s.posts.find((p) => p.id === id));
  const meId = useNest((s) => s.user?.id);
  const toast = useToast();
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Item | null>(null);
  const [emoji, setEmoji] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<Sort>("best");
  const [sending, setSending] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [postError, setPostError] = useState<{ id: string; message: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // GET /posts/:id (header count, and the post itself when opened from a link)
  useEffect(() => {
    let cancelled = false;
    api.social
      .post(id)
      .then((p) => !cancelled && ingestPosts([p]))
      .catch((e) => !cancelled && setPostError({ id, message: isApiError(e, "FOLLOWERS_ONLY") ? "This post is visible to followers only." : errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // GET /posts/:id/comments?sort=
  const key = `${id}|${sort}`;
  const [data, setData] = useState<ListState | null>(null);
  const list = data?.key === key ? data : null;

  useEffect(() => {
    let cancelled = false;
    api.social
      .comments(id, { sort, page: 1, limit: PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        setData({ key, items: res.data.map(toItem), page: 1, hasMore: morePages(res.pagination, res.data.length, 1) });
      })
      .catch((e) => !cancelled && setData({ key, items: [], page: 1, hasMore: false, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [id, sort, key]);

  const setItems = (fn: (items: Item[]) => Item[]) => setData((d) => (d ? { ...d, items: fn(d.items) } : d));
  const updateItem = (cid: string, fn: (c: Item) => Item) =>
    setItems((items) =>
      items.map((c) => (c.id === cid ? fn(c) : c.replies?.some((r) => r.id === cid) ? { ...c, replies: c.replies.map((r) => (r.id === cid ? fn(r) : r)) } : c)),
    );

  const loadMore = async () => {
    if (!list || loadingMore) return;
    setLoadingMore(true);
    const page = list.page + 1;
    try {
      const res = await api.social.comments(id, { sort, page, limit: PAGE_SIZE });
      setData((d) =>
        d && d.key === key
          ? {
              ...d,
              page,
              hasMore: morePages(res.pagination, res.data.length, page),
              items: [...d.items, ...res.data.map(toItem).filter((c) => !d.items.some((x) => x.id === c.id))],
            }
          : d,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const loadReplies = async (c: Item) => {
    try {
      const res = await api.social.comments(id, { parentId: c.id, sort: "newest", page: 1, limit: 100 });
      // oldest reply first, like a conversation
      const replies = res.data.map(toItem).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      updateItem(c.id, (x) => ({ ...x, replies, replyCount: Math.max(x.replyCount, replies.length) }));
      setExpanded((m) => ({ ...m, [c.id]: true }));
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const send = async () => {
    const t = text.trim();
    if (!t || !post || sending) return;
    setSending(true);
    const parent = replyTo;
    try {
      const created = toItem(await api.social.comment(post.id, t, parent?.id));
      if (parent) {
        if (parent.replies) {
          updateItem(parent.id, (x) => ({ ...x, replies: [...(x.replies ?? []), created], replyCount: x.replyCount + 1 }));
          setExpanded((m) => ({ ...m, [parent.id]: true }));
        } else {
          updateItem(parent.id, (x) => ({ ...x, replyCount: x.replyCount + 1 }));
          void loadReplies(parent);
        }
      } else {
        setItems((items) => [created, ...items]);
      }
      patchPost(post.id, (p) => ({ comments: p.comments + 1 }));
      setText("");
      setReplyTo(null);
      setEmoji(false);
      toast(parent ? "Reply posted" : "Comment posted", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSending(false);
    }
  };

  const toggleLike = async (c: Item) => {
    const was = c.liked;
    const apply = (on: boolean, count?: number) =>
      updateItem(c.id, (x) => ({ ...x, liked: on, likes: count ?? (x.liked === on ? x.likes : Math.max(0, x.likes + (on ? 1 : -1))) }));
    apply(!was);
    try {
      const r = was ? await api.social.unlikeComment(c.id) : await api.social.likeComment(c.id);
      if (r && typeof r.count === "number") apply(r.active ?? !was, r.count);
    } catch (e) {
      apply(was);
      toast(errorMessage(e), "error");
    }
  };

  const remove = async (c: Item, parentId?: string) => {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await api.social.deleteComment(c.id);
      if (parentId) {
        updateItem(parentId, (x) => ({ ...x, replies: x.replies?.filter((r) => r.id !== c.id), replyCount: Math.max(0, x.replyCount - 1) }));
      } else {
        setItems((items) => items.filter((x) => x.id !== c.id));
      }
      if (replyTo?.id === c.id) setReplyTo(null);
      patchPost(id, (p) => ({ comments: Math.max(0, p.comments - 1 - (parentId ? 0 : c.replyCount)) }));
      toast("Comment deleted", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const renderComment = (c: Item, nested = false, parentId?: string) => {
    const isLiked = c.liked;
    const replies = c.replies ?? [];
    const showAll = !!expanded[c.id];
    const visible = showAll ? replies : replies.slice(0, 1);
    const canDelete = c.authorId === meId || post?.authorId === meId;
    return (
      <div key={c.id} className={cn("flex flex-col gap-2", nested && "ml-3")}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Avatar src={c.authorAvatar} alt={c.authorName} size={nested ? 26 : 32} />
            <span className="text-[15px] font-semibold text-text">{c.authorName}</span>
            <span className="text-xs text-dim">· {timeAgo(c.createdAt)}</span>
          </div>
          {!nested && (
            <button type="button" onClick={() => toggleLike(c)} className="flex items-center gap-1.5 text-xs text-muted">
              <span className={cn("grid h-6 w-6 place-items-center rounded-full", isLiked ? "bg-[#ff2d55] text-white" : "bg-white text-[#0d0d0d]")}>
                <IconHeart size={13} filled />
              </span>
              {compact(c.likes)}
            </button>
          )}
        </div>
        <div className="flex items-end justify-between gap-4 pl-[42px]">
          <p className="text-[13px] leading-relaxed text-muted">{c.text}</p>
          <div className="flex shrink-0 items-center gap-3">
            {canDelete && (
              <button type="button" onClick={() => remove(c, parentId)} className="shrink-0 text-[13px] text-dim hover:text-danger">
                Delete
              </button>
            )}
            {!nested && (
              <button
                type="button"
                onClick={() => {
                  setReplyTo(c);
                  inputRef.current?.focus();
                }}
                className="shrink-0 text-[13px] font-semibold text-text hover:text-accent"
              >
                Reply
              </button>
            )}
          </div>
        </div>
        {!nested && visible.length > 0 && (
          <div className="flex flex-col gap-3 pl-[12px]">
            {visible.map((r) => renderComment(r, true, c.id))}
            {replies.length > 1 && !showAll && (
              <button type="button" onClick={() => setExpanded((m) => ({ ...m, [c.id]: true }))} className="ml-3 text-left text-[13px] font-semibold text-text hover:text-accent">
                View {replies.length - 1} more replies
              </button>
            )}
          </div>
        )}
        {!nested && !c.replies && c.replyCount > 0 && (
          <div className="flex flex-col gap-3 pl-[12px]">
            <button type="button" onClick={() => loadReplies(c)} className="ml-3 text-left text-[13px] font-semibold text-text hover:text-accent">
              View {c.replyCount} {c.replyCount === 1 ? "reply" : "replies"}
            </button>
          </div>
        )}
      </div>
    );
  };

  const items = list?.items ?? [];

  return (
    <FlowPage title={post ? `Comment ${compact(post.comments)}` : "Comments"} width="md" className="pb-32">
      {!post ? (
        postError?.id === id ? (
          <EmptyState title="Post not found" sub={postError.message} />
        ) : (
          <div className="grid min-h-[30vh] place-items-center">
            <Spinner />
          </div>
        )
      ) : (
        <>
          <div className="mb-3 flex justify-end gap-4 text-[13px]">
            {(["best", "newest"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSort(s)}
                className={cn("font-semibold transition", sort === s ? "text-accent" : "text-muted hover:text-text")}
              >
                {s === "best" ? "Best" : "Newest"}
              </button>
            ))}
          </div>
          {!list ? (
            <div className="grid min-h-[30vh] place-items-center">
              <Spinner />
            </div>
          ) : list.error && items.length === 0 ? (
            <EmptyState title="Couldn't load comments" sub={list.error} />
          ) : items.length === 0 ? (
            <EmptyState title="No comments yet" sub="Be the first to say something." />
          ) : (
            <div className="flex flex-col gap-3">
              {items.map((c) => (
                <div key={c.id} className="rounded-[16px] bg-surface-2 p-4">
                  {renderComment(c)}
                </div>
              ))}
              {list.hasMore && (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="mx-auto mt-2 flex items-center gap-2 text-[13px] font-semibold text-text hover:text-accent disabled:opacity-60"
                >
                  {loadingMore && <Spinner className="h-4 w-4" />}
                  Load more comments
                </button>
              )}
            </div>
          )}
        </>
      )}

      {post && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/95 px-5 py-4 backdrop-blur md:px-10">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-2">
            {replyTo && (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs text-muted">
                  Replying to <span className="font-semibold text-text">{replyTo.authorName}</span>
                  <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="text-dim hover:text-text">
                    <IconClose size={12} />
                  </button>
                </span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <div className="relative flex h-13 flex-1 items-center rounded-full bg-surface px-6">
                <input
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, 1000))}
                  onKeyDown={(e) => e.key === "Enter" && send()}
                  placeholder="Type a message…"
                  className="h-full flex-1 bg-transparent text-sm text-text placeholder:text-dim"
                />
                <button type="button" onClick={() => setEmoji((v) => !v)} className="text-text hover:text-accent" aria-label="Emoji">
                  <IconSmile size={20} />
                </button>
                {emoji && (
                  <div className="absolute bottom-[60px] right-0 grid w-[240px] grid-cols-8 gap-1 rounded-[16px] border border-border bg-[#141414] p-2 shadow-2xl">
                    {EMOJIS.map((e) => (
                      <button key={e} type="button" onClick={() => setText((t) => t + e)} className="grid h-7 w-7 place-items-center rounded-md text-lg hover:bg-surface">
                        {e}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={send}
                disabled={!text.trim() || sending}
                className="grid h-13 w-13 shrink-0 place-items-center rounded-full bg-accent-gradient text-white shadow-[0_8px_24px_rgba(255,106,0,0.35)] transition hover:brightness-110 disabled:opacity-50"
                aria-label="Send"
              >
                {sending ? <Spinner className="border-white border-t-transparent" /> : <IconSend size={22} />}
              </button>
            </div>
          </div>
        </div>
      )}
    </FlowPage>
  );
}
