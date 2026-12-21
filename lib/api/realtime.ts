"use client";

/**
 * Socket.IO `/realtime` namespace (web has no push): live notifications, chat, typing,
 * presence and door scan counts. Connects straight to the API host over websocket
 * (the Next proxy does not carry websockets; websocket transport is not subject to CORS).
 */
import { io, type Socket } from "socket.io-client";
import { refreshSession, tokens } from "./client";
import type { MessageDto, NotificationDto } from "./types";

const SOCKET_URL = (process.env.NEXT_PUBLIC_NEST_SOCKET_URL ?? "https://nest-event-api.deployment.cc").replace(/\/+$/, "");

export interface ServerEvents {
  connected: (p: unknown) => void;
  "notification:new": (n: NotificationDto) => void;
  "notification:unread-count": (p: { count?: number; unread?: number; unreadCount?: number } | number) => void;
  "message:new": (m: MessageDto) => void;
  "conversation:updated": (c: { id?: string; conversationId?: string; [k: string]: unknown }) => void;
  "message:read": (p: { conversationId: string; [k: string]: unknown }) => void;
  typing: (p: { conversationId: string; userId: string; typing?: boolean }) => void;
  "presence:update": (p: { userId: string; online: boolean }) => void;
  "scan:update": (p: { eventId: string; [k: string]: unknown }) => void;
}

let socket: Socket | null = null;
let presenceTimer: ReturnType<typeof setInterval> | null = null;

export function getSocket(): Socket | null {
  if (typeof window === "undefined") return null;
  const token = tokens.access;
  if (!token) return null;
  if (socket) return socket;
  socket = io(`${SOCKET_URL}/realtime`, {
    transports: ["websocket"],
    auth: (cb) => cb({ token: tokens.access }),
    reconnection: true,
    reconnectionDelay: 1500,
  });
  socket.on("connect_error", async (err) => {
    // expired access token: rotate and let socket.io reconnect with the new one
    if (/unauthor|jwt|token/i.test(err.message)) {
      const ok = await refreshSession();
      if (!ok) disconnectSocket();
    }
  });
  presenceTimer = setInterval(() => socket?.connected && socket.emit("presence:ping"), 30_000);
  return socket;
}

export function disconnectSocket() {
  if (presenceTimer) clearInterval(presenceTimer);
  presenceTimer = null;
  socket?.disconnect();
  socket = null;
}

/** Subscribe to a server event; returns an unsubscribe function. */
export function onRealtime<K extends keyof ServerEvents>(event: K, handler: ServerEvents[K]): () => void {
  const s = getSocket();
  if (!s) return () => {};
  s.on(event as string, handler as (...a: unknown[]) => void);
  return () => {
    s.off(event as string, handler as (...a: unknown[]) => void);
  };
}

export const realtime = {
  joinConversation: (conversationId: string) => getSocket()?.emit("conversation:join", { conversationId }),
  leaveConversation: (conversationId: string) => getSocket()?.emit("conversation:leave", { conversationId }),
  typing: (conversationId: string, typing = true) => getSocket()?.emit("typing", { conversationId, typing }),
  markRead: (conversationId: string) => getSocket()?.emit("message:read", { conversationId }),
  joinDoor: (eventId: string) => getSocket()?.emit("door:join", { eventId }),
  leaveDoor: (eventId: string) => getSocket()?.emit("door:leave", { eventId }),
};

tokens.onChange((signedIn) => {
  if (!signedIn) disconnectSocket();
});
