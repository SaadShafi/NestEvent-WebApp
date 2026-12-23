"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar, EmptyState, PageTitle, Spinner } from "@/components/ui/primitives";
import { IconAttachment, IconCheck, IconDoc, IconDots, IconSearch, IconSend, IconSmile, IconTrash } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage, newIdempotencyKey, type Dto } from "@/lib/api";
import { conversationFromApi, messageFromApi } from "@/lib/api/mappers";
import { getSocket, onRealtime, realtime } from "@/lib/api/realtime";
import { useNest } from "@/lib/store";
import type { Conversation, Message } from "@/lib/types";
import { clockTime, cn, timeAgo, uploadFilesTo } from "@/lib/utils";

const EMOJIS = ["😀", "😂", "🔥", "❤️", "🙌", "👏", "🎉", "😍", "🤩", "👀", "💯", "🙏", "😎", "🥳", "✨", "🧡"];
const CONV_PAGE = 30;
const MSG_PAGE = 30;
/** REST fallback when the socket can't connect. */
const POLL_MS = 8_000;

export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="grid h-[calc(100vh-var(--topbar-h))] place-items-center text-dim">Loading…</div>}>
      <Messages />
    </Suspense>
  );
}

const attachmentPreview = (n: number, a?: Dto.AttachmentDto) =>
  !a ? "" : a.kind === "image" ? (n > 1 ? `${n} photos` : "Sent a photo") : a.kind === "video" ? (n > 1 ? `${n} videos` : "Sent a video") : `Sent ${a.name ?? "a file"}`;

/** Conversation row: the participant's title is the subtitle; the last message is the snippet line. */
function convFromApi(c: Dto.ConversationDto): Conversation & { preview: string } {
  const conv = conversationFromApi(c);
  return { ...conv, subtitle: c.participant?.title ?? "", preview: c.lastMessage?.text || c.lastMessage?.preview || "" };
}

const sortConvs = <T extends Conversation>(list: T[]) =>
  [...list].sort((a, b) => (Date.parse(b.lastAt) || 0) - (Date.parse(a.lastAt) || 0));

const fmtLast = (v: string) => (v && !Number.isNaN(Date.parse(v)) ? timeAgo(v) : v);

const kindOf = (mime: string): Dto.AttachmentDto["kind"] =>
  mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "file";

/** Merge API messages into the store copy of one conversation (dedupe by id, replace optimistic copies). */
function mergeMessages(conversationId: string, incoming: Message[], clientIds: (string | undefined)[] = []) {
  useNest.setState((s) => {
    const tmpIds = new Set(clientIds.filter(Boolean).map((c) => `tmp-${c}`));
    const ids = new Set(incoming.map((m) => m.id));
    const others = s.messages.filter((m) => m.conversationId !== conversationId);
    const mine = s.messages.filter((m) => m.conversationId === conversationId && !ids.has(m.id) && !tmpIds.has(m.id));
    const merged = [...mine, ...incoming].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return { messages: [...others, ...merged] };
  });
}

function Messages() {
  const params = useSearchParams();
  const router = useRouter();
  const meId = useNest((s) => s.user?.id);
  const conversations = useNest((s) => s.conversations);
  const messages = useNest((s) => s.messages);
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [menu, setMenu] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Conversation list (GET /conversations, cursor) + last-message previews.
  const [listLoaded, setListLoaded] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const convCursor = useRef<{ cursor: string | null; busy: boolean }>({ cursor: null, busy: false });
  // Thread paging (GET /conversations/:id/messages, newest first) per conversation.
  const [threadLoaded, setThreadLoaded] = useState<Record<string, boolean>>({});
  const older = useRef<Record<string, { cursor: string | null; busy: boolean }>>({});
  const [loadingOlder, setLoadingOlder] = useState(false);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const [typing, setTyping] = useState<Record<string, boolean>>({});
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastTypingEmit = useRef(0);
  const stopTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeId = params.get("c") ?? conversations[0]?.id ?? null;
  const active = conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null;
  const activeRef = useRef<string | null>(null);
  useEffect(() => {
    activeRef.current = active?.id ?? null;
  }, [active?.id]);

  const applyConversations = useCallback((list: Dto.ConversationDto[], append: boolean) => {
    const mapped = list.map(convFromApi);
    setPreviews((p) => ({ ...p, ...Object.fromEntries(mapped.map((c) => [c.id, c.preview])) }));
    useNest.setState((s) => {
      const fresh = mapped.map((c) => {
        const { preview, ...conv } = c;
        void preview;
        return conv;
      });
      const ids = new Set(fresh.map((c) => c.id));
      // keep rows the API list doesn't (yet) include, e.g. a conversation just started from a profile
      const keep = append ? s.conversations.filter((c) => !ids.has(c.id)) : s.conversations.filter((c) => !ids.has(c.id) && c.id === activeRef.current);
      return { conversations: append ? [...keep, ...fresh] : sortConvs([...fresh, ...keep]) };
    });
  }, []);

  const refreshConversations = useCallback(
    () =>
      api.messaging
        .conversations({ limit: CONV_PAGE })
        .then((res) => {
          applyConversations(res.data, false);
          convCursor.current = { cursor: res.pagination?.nextCursor ?? null, busy: false };
          setListLoaded(true);
        })
        .catch((e) => {
          setListLoaded(true);
          toast(errorMessage(e), "error");
        }),
    [applyConversations, toast],
  );

  useEffect(() => {
    if (!meId) return;
    void refreshConversations();
  }, [meId, refreshConversations]);

  const loadMoreConversations = async () => {
    const { cursor, busy } = convCursor.current;
    if (!cursor || busy) return;
    convCursor.current = { cursor, busy: true };
    try {
      const res = await api.messaging.conversations({ cursor, limit: CONV_PAGE });
      applyConversations(res.data, true);
      convCursor.current = { cursor: res.pagination?.nextCursor ?? null, busy: false };
    } catch (e) {
      convCursor.current = { cursor, busy: false };
      toast(errorMessage(e), "error");
    }
  };

  const markRead = useCallback((id: string) => {
    useNest.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) }));
    realtime.markRead(id);
    api.messaging.read(id).catch(() => {});
  }, []);

  /** Newest page of a thread, merged into the store (also the polling fallback). */
  const fetchLatest = useCallback(
    (id: string) =>
      api.messaging.messages(id, { limit: MSG_PAGE }).then((res) => {
        const list = res.data.map((m) => messageFromApi(m, meId));
        mergeMessages(id, list, res.data.map((m) => m.clientId));
        if (!older.current[id]) older.current[id] = { cursor: res.pagination?.nextCursor ?? null, busy: false };
        setThreadLoaded((t) => (t[id] ? t : { ...t, [id]: true }));
        return res;
      }),
    [meId],
  );

  // Open a conversation: load its messages, join its socket room, mark it read.
  const activeConvId = active?.id;
  useEffect(() => {
    if (!activeConvId || !meId) return;
    delete older.current[activeConvId];
    fetchLatest(activeConvId)
      .then(() => markRead(activeConvId))
      .catch((e) => {
        setThreadLoaded((t) => ({ ...t, [activeConvId]: true }));
        toast(errorMessage(e), "error");
      });
    realtime.joinConversation(activeConvId);
    return () => {
      realtime.leaveConversation(activeConvId);
    };
  }, [activeConvId, meId, fetchLatest, markRead, toast]);

  // Live updates over the socket.
  useEffect(() => {
    if (!meId) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void refreshConversations(), 500);
    };
    const offs = [
      onRealtime("message:new", (m) => {
        const msg = messageFromApi(m, meId);
        mergeMessages(m.conversationId, [msg], [m.clientId]);
        const preview = m.text || attachmentPreview(m.attachments?.length ?? 0, m.attachments?.[0] ?? m.attachment);
        setPreviews((p) => ({ ...p, [m.conversationId]: preview }));
        const isActive = activeRef.current === m.conversationId;
        const known = useNest.getState().conversations.some((c) => c.id === m.conversationId);
        if (!known) scheduleRefresh();
        useNest.setState((s) => ({
          conversations: sortConvs(
            s.conversations.map((c) =>
              c.id === m.conversationId
                ? { ...c, lastAt: m.createdAt, unread: msg.senderId !== "me" && !isActive ? c.unread + 1 : c.unread }
                : c,
            ),
          ),
        }));
        if (isActive && msg.senderId !== "me") markRead(m.conversationId);
        if (msg.senderId !== "me") setTyping((t) => ({ ...t, [m.conversationId]: false }));
      }),
      onRealtime("conversation:updated", () => scheduleRefresh()),
      onRealtime("message:read", (p) => {
        const reader = (p.userId ?? p.readerId ?? p.readBy) as string | undefined;
        if (reader && reader === meId) return;
        useNest.setState((s) => ({
          messages: s.messages.map((x) => (x.conversationId === p.conversationId && x.senderId === "me" && !x.read ? { ...x, read: true } : x)),
        }));
      }),
      onRealtime("typing", (p) => {
        if (!p?.conversationId || p.userId === meId) return;
        const on = p.typing !== false;
        setTyping((t) => ({ ...t, [p.conversationId]: on }));
        clearTimeout(typingTimers.current[p.conversationId]);
        if (on) typingTimers.current[p.conversationId] = setTimeout(() => setTyping((t) => ({ ...t, [p.conversationId]: false })), 5000);
      }),
      onRealtime("presence:update", (p) => {
        useNest.setState((s) => ({
          conversations: s.conversations.map((c) => (c.participantId === p.userId ? { ...c, online: p.online } : c)),
        }));
      }),
    ];
    const timers = typingTimers.current;
    return () => {
      offs.forEach((off) => off());
      if (refreshTimer) clearTimeout(refreshTimer);
      Object.values(timers).forEach(clearTimeout);
    };
  }, [meId, refreshConversations, markRead]);

  // REST polling while the socket is down.
  useEffect(() => {
    if (!meId) return;
    let tick = 0;
    const iv = setInterval(() => {
      if (getSocket()?.connected) return;
      tick++;
      const id = activeRef.current;
      if (id) {
        fetchLatest(id)
          .then((res) => {
            if (res.data.some((m) => m.senderId !== meId && !m.readAt)) markRead(id);
          })
          .catch(() => {});
      }
      if (tick % 2 === 0) void refreshConversations();
    }, POLL_MS);
    return () => clearInterval(iv);
  }, [meId, fetchLatest, markRead, refreshConversations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.name.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q) || (previews[c.id] ?? "").toLowerCase().includes(q));
  }, [conversations, query, previews]);

  const thread = useMemo(() => (active ? messages.filter((m) => m.conversationId === active.id) : []), [messages, active]);

  const lastSnippet = (id: string) => {
    const last = [...messages].reverse().find((m) => m.conversationId === id);
    if (!last) return previews[id] ?? "";
    if (last.attachment && !last.text) return last.attachment.type.startsWith("image") ? "Sent a photo" : `Sent ${last.attachment.name}`;
    return last.text;
  };

  // Keep the view pinned to the newest message; keep the position when older messages are prepended.
  const lastMsgId = thread[thread.length - 1]?.id;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop = anchor.current.top + (el.scrollHeight - anchor.current.height);
      anchor.current = null;
    }
  }, [thread.length]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastMsgId, active?.id]);

  const loadOlder = async () => {
    const id = active?.id;
    const o = id ? older.current[id] : undefined;
    const el = scrollRef.current;
    if (!id || !o || !o.cursor || o.busy || !el) return;
    const cursor = o.cursor;
    older.current[id] = { cursor, busy: true };
    setLoadingOlder(true);
    try {
      const res = await api.messaging.messages(id, { cursor, limit: MSG_PAGE });
      anchor.current = { height: el.scrollHeight, top: el.scrollTop };
      mergeMessages(id, res.data.map((m) => messageFromApi(m, meId)));
      older.current[id] = { cursor: res.pagination?.nextCursor ?? null, busy: false };
    } catch (e) {
      older.current[id] = { cursor, busy: false };
      toast(errorMessage(e), "error");
    } finally {
      setLoadingOlder(false);
    }
  };

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu]);

  const open = (id: string) => router.replace(`/messages?c=${id}`);

  const onType = (v: string) => {
    setText(v);
    if (!active) return;
    const now = Date.now();
    if (v && now - lastTypingEmit.current > 2000) {
      lastTypingEmit.current = now;
      realtime.typing(active.id, true);
    }
    if (stopTypingTimer.current) clearTimeout(stopTypingTimer.current);
    const id = active.id;
    stopTypingTimer.current = setTimeout(() => {
      lastTypingEmit.current = 0;
      realtime.typing(id, false);
    }, 3000);
  };

  /** POST /conversations/:id/messages with an optimistic copy (clientId) that the response / socket replaces. */
  const deliver = async (conversationId: string, body: { text?: string; attachments?: Dto.AttachmentDto[] }) => {
    const clientId = newIdempotencyKey();
    const a = body.attachments?.[0];
    const tmp: Message = {
      id: `tmp-${clientId}`,
      conversationId,
      senderId: "me",
      text: body.text ?? "",
      attachment: a ? { url: a.url, name: a.name ?? a.kind, type: a.mimeType ?? a.kind } : undefined,
      createdAt: new Date().toISOString(),
      read: false,
    };
    useNest.setState((s) => ({ messages: [...s.messages, tmp] }));
    const preview = body.text || attachmentPreview(body.attachments?.length ?? 0, a);
    setPreviews((p) => ({ ...p, [conversationId]: preview }));
    useNest.setState((s) => ({
      conversations: sortConvs(s.conversations.map((c) => (c.id === conversationId ? { ...c, lastAt: tmp.createdAt } : c))),
    }));
    try {
      const m = await api.messaging.send(conversationId, { ...body, clientId });
      mergeMessages(conversationId, [messageFromApi(m, meId)], [clientId]);
    } catch (e) {
      useNest.setState((s) => ({ messages: s.messages.filter((x) => x.id !== tmp.id) }));
      toast(errorMessage(e), "error");
      throw e;
    }
  };

  /** DELETE /conversations/messages/:id (own messages only); the inbox preview follows the new last message. */
  const removeMessage = async (m: Message) => {
    if (!window.confirm("Delete this message?")) return;
    try {
      await api.messaging.deleteMessage(m.id);
      useNest.setState((s) => ({ messages: s.messages.filter((x) => x.id !== m.id) }));
      const last = [...useNest.getState().messages].reverse().find((x) => x.conversationId === m.conversationId);
      setPreviews((p) => ({ ...p, [m.conversationId]: last ? last.text || (last.attachment ? `Sent ${last.attachment.name}` : "") : "" }));
      toast("Message deleted", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const send = () => {
    const t = text.trim();
    if (!t || !active) return;
    setText("");
    setEmoji(false);
    if (stopTypingTimer.current) clearTimeout(stopTypingTimer.current);
    lastTypingEmit.current = 0;
    realtime.typing(active.id, false);
    deliver(active.id, { text: t }).catch(() => setText((cur) => cur || t));
  };

  const attach = async (list: FileList | null) => {
    if (!list?.length || !active) return;
    const conversationId = active.id;
    setUploading(true);
    try {
      const [file] = await uploadFilesTo([list[0]], "chat_attachment");
      if (file) {
        await deliver(conversationId, {
          attachments: [{ kind: kindOf(file.type), url: file.url, name: file.name, size: file.size, mimeType: file.type }],
        }).catch(() => {});
      }
    } catch (e) {
      toast(errorMessage(e, "Upload failed"), "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const isTyping = !!(active && typing[active.id]);
  const threadLoading = !!active && !threadLoaded[active.id] && thread.length === 0;

  return (
    <div className="-mx-4 -mb-16 -mt-8 flex h-[calc(100vh-var(--topbar-h))] overflow-hidden md:-mx-6 md:-mb-20 lg:-mx-8">
      {/* left list */}
      <aside className={cn("flex w-full shrink-0 flex-col border-r border-border md:w-[235px] lg:w-[260px]", active && "hidden md:flex")}>
        <div className="px-4 pt-6">
          <PageTitle>Messages</PageTitle>
          <div className="mt-4 flex h-11 items-center gap-2 rounded-[12px] bg-surface px-4">
            <IconSearch size={16} className="text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              className="h-full flex-1 bg-transparent text-[13px] text-text placeholder:text-dim"
            />
          </div>
        </div>
        <div
          className="mt-4 flex-1 overflow-y-auto border-t border-border"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) void loadMoreConversations();
          }}
        >
          {!listLoaded && filtered.length === 0 && (
            <div className="grid place-items-center p-6">
              <Spinner />
            </div>
          )}
          {listLoaded && filtered.length === 0 && (
            <p className="p-4 text-sm text-dim">{query.trim() ? "No conversations found." : "No conversations yet. Message someone from their profile."}</p>
          )}
          {filtered.map((c) => {
            const isActive = c.id === active?.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => open(c.id)}
                className={cn("flex w-full items-start gap-3 px-4 py-4 text-left transition hover:bg-surface", isActive && "bg-surface-2")}
              >
                <span className="relative shrink-0">
                  <Avatar src={c.avatar} alt={c.name} size={44} />
                  {c.online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-bg bg-success" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[15px] font-semibold text-text">{c.name}</span>
                    <span className="shrink-0 text-[10px] text-dim">{fmtLast(c.lastAt)}</span>
                  </span>
                  <span className="block truncate text-xs text-muted">{c.subtitle}</span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-text/80">{lastSnippet(c.id)}</span>
                    {c.unread > 0 && (
                      <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">{c.unread}</span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* chat pane */}
      <section className={cn("flex min-w-0 flex-1 flex-col", !active && "hidden md:flex")}>
        {!active ? (
          <div className="grid flex-1 place-items-center p-6">
            <EmptyState title="No conversation selected" sub="Pick a conversation from the list to start chatting." />
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-border px-5 py-3">
              <button type="button" className="md:hidden text-muted" onClick={() => router.replace("/messages")} aria-label="Back">
                ‹
              </button>
              <span className="relative">
                <Avatar src={active.avatar} alt={active.name} size={36} />
                {active.online && <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-bg bg-success" />}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[15px] font-semibold text-text">{active.name}</p>
                {isTyping ? (
                  <p className="text-[11px] text-accent">typing…</p>
                ) : (
                  <p className={cn("text-[11px]", active.online ? "text-success" : "text-dim")}>● {active.online ? "Online" : "Offline"}</p>
                )}
              </div>
              <div ref={menuRef} className="relative">
                <button type="button" onClick={() => setMenu((m) => !m)} className="grid h-9 w-9 place-items-center rounded-full text-accent hover:bg-surface" aria-label="More">
                  <IconDots size={20} />
                </button>
                {menu && (
                  <div className="absolute right-0 top-11 z-20 w-44 rounded-[14px] border border-border bg-[#141414] p-1 shadow-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        router.push(`/users/${active.participantId}`);
                      }}
                      className="block w-full rounded-[10px] px-3 py-2 text-left text-sm text-text hover:bg-surface"
                    >
                      View profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(false);
                        markRead(active.id);
                        toast("Marked as read", "success");
                      }}
                      className="block w-full rounded-[10px] px-3 py-2 text-left text-sm text-text hover:bg-surface"
                    >
                      Mark as read
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto px-5 py-4"
              onScroll={(e) => {
                if (e.currentTarget.scrollTop < 80) void loadOlder();
              }}
            >
              {loadingOlder && (
                <div className="mb-3 grid place-items-center">
                  <Spinner className="h-4 w-4" />
                </div>
              )}
              <div className="mb-4 flex items-center gap-4">
                <span className="h-px flex-1 bg-border" />
                <span className="text-[11px] text-muted">Today</span>
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="flex flex-col gap-5">
                {threadLoading && (
                  <div className="grid place-items-center">
                    <Spinner />
                  </div>
                )}
                {!threadLoading && thread.length === 0 && <p className="text-center text-sm text-dim">Say hello to {active.name} 👋</p>}
                {thread.map((m) => (
                  <Bubble key={m.id} m={m} avatar={active.avatar} onDelete={removeMessage} />
                ))}
              </div>
            </div>

            <div className="border-t border-border px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-13 flex-1 items-center gap-3 rounded-full bg-surface px-4">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="text-muted hover:text-text disabled:opacity-50"
                    aria-label="Attach file"
                  >
                    <IconAttachment size={20} />
                  </button>
                  <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" className="hidden" onChange={(e) => attach(e.target.files)} />
                  <input
                    value={text}
                    onChange={(e) => onType(e.target.value.slice(0, 2000))}
                    onKeyDown={(e) => e.key === "Enter" && send()}
                    placeholder={uploading ? "Uploading…" : "Type a message…"}
                    className="h-full flex-1 bg-transparent text-sm text-text placeholder:text-dim"
                  />
                  <button type="button" onClick={() => setEmoji((v) => !v)} className="text-muted hover:text-text" aria-label="Emoji">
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
                  disabled={!text.trim()}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-gradient text-white shadow-[0_8px_24px_rgba(255,106,0,0.35)] transition hover:brightness-110 disabled:opacity-50"
                  aria-label="Send"
                >
                  <IconSend size={20} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Attachment({ a }: { a: NonNullable<Message["attachment"]> }) {
  if (a.type.startsWith("image")) {
    return (
      <a href={a.url} target="_blank" rel="noreferrer" className="relative block h-[180px] w-[240px] overflow-hidden rounded-[14px] bg-surface-3">
        <Image src={a.url} alt={a.name} fill sizes="240px" className="object-cover" unoptimized />
      </a>
    );
  }
  return (
    <a href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-surface-3 px-3 py-2 text-xs text-text hover:bg-border">
      <IconDoc size={16} className="text-accent" />
      <span className="max-w-[200px] truncate">{a.name}</span>
    </a>
  );
}

function Bubble({ m, avatar, onDelete }: { m: Message; avatar?: string; onDelete?: (m: Message) => void }) {
  const mine = m.senderId === "me";
  // own messages: a delete action shows on hover (desktop) or after a long press (touch)
  const [actions, setActions] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  if (mine) {
    const deletable = !!onDelete && !m.id.startsWith("tmp-");
    return (
      <div
        className="group flex items-center justify-end gap-2"
        onTouchStart={() => {
          if (!deletable) return;
          cancelPress();
          press.current = setTimeout(() => setActions(true), 500);
        }}
        onTouchEnd={cancelPress}
        onTouchMove={cancelPress}
        onMouseLeave={() => setActions(false)}
      >
        {deletable && (
          <button
            type="button"
            onClick={() => {
              setActions(false);
              onDelete(m);
            }}
            className={cn(
              "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface text-danger transition hover:bg-surface-3 focus:opacity-100",
              actions ? "opacity-100" : "opacity-0 group-hover:opacity-100",
            )}
            aria-label="Delete message"
            title="Delete message"
          >
            <IconTrash size={15} />
          </button>
        )}
        <div className="max-w-[70%] rounded-[16px] bg-surface px-4 py-3">
          {m.attachment && <div className={cn(m.text && "mb-2")}><Attachment a={m.attachment} /></div>}
          {m.text && <p className="text-[14px] text-text">{m.text}</p>}
          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-dim">
            {clockTime(m.createdAt)}
            <span className={cn("inline-flex", m.read ? "text-accent" : "text-dim")}>
              <IconCheck size={11} />
              <IconCheck size={11} className="-ml-1.5" />
            </span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex max-w-[70%] flex-col gap-1">
      {m.attachment && <Attachment a={m.attachment} />}
      {m.text && <p className="text-[14px] text-text">{m.text}</p>}
      <div className="flex items-center gap-2">
        <Avatar src={avatar} size={24} />
        <span className="text-[10px] text-dim">{clockTime(m.createdAt)}</span>
      </div>
    </div>
  );
}
