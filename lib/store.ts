"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  AUTO_REPLIES,
  CONVERSATIONS,
  EVENTS,
  MESSAGES,
  ORGANIZATIONS,
  POSTS,
  COMMENTS,
  EV1_EXTRAS,
  VIP_TIERS,
} from "./data";
import { orderTotals } from "./pricing";
import type {
  CartLine,
  CheckoutAnswers,
  Comment,
  Conversation,
  DeliveryAddress,
  EventItem,
  Message,
  Order,
  Organization,
  GuestRefund,
  GuestRefundStatus,
  Post,
  Review,
  Role,
  Rsvp,
  BoostCampaign,
  SmsBlast,
  TeamInvitation,
  User,
} from "./types";
import { ticketCode, uid } from "./utils";

export interface DraftEvent extends Partial<EventItem> {
  id: string;
  step?: number;
}

export interface NestState {
  hydrated: boolean;
  // auth
  user: User | null;
  role: Role;
  onboarded: boolean;
  // preferences
  interests: string[];
  favorites: string[];
  following: string[];
  followers: string[];
  followRequests: string[];
  savedPosts: string[];
  likedPosts: string[];
  currentLocation: string;
  notifications: { id: string; text: string; read: boolean; at: string; href?: string }[];
  // shopping
  cart: { eventId: string; lines: CartLine[]; answers?: CheckoutAnswers } | null;
  addresses: DeliveryAddress[];
  orders: Order[];
  // content
  events: EventItem[];
  posts: Post[];
  comments: Comment[];
  conversations: Conversation[];
  messages: Message[];
  organizations: Organization[];
  draft: DraftEvent | null;
  // guest event actions
  rsvps: Rsvp[];
  unlockedEvents: string[];
  refundRequests: GuestRefund[];
  reviews: Review[];
  /** Tickets the organizer sold in person (kept apart from the signed-in guest's own orders). */
  doorOrders: Order[];
  invitations: TeamInvitation[];
  smsBlasts: SmsBlast[];
  boosts: BoostCampaign[];

  // actions
  setHydrated: () => void;
  setRole: (r: Role) => void;
  signIn: (email: string, role?: Role) => void;
  signUp: (u: Partial<User>) => void;
  signOut: () => void;
  updateUser: (patch: Partial<User>) => void;
  setOnboarded: (v: boolean) => void;
  setInterests: (v: string[]) => void;
  toggleFavorite: (eventId: string) => void;
  toggleFollow: (personId: string) => void;
  removeFollower: (personId: string) => void;
  acceptRequest: (personId: string) => void;
  declineRequest: (personId: string) => void;
  toggleSave: (postId: string) => void;
  toggleLike: (postId: string) => void;
  setCurrentLocation: (s: string) => void;
  markNotificationsRead: () => void;

  setCart: (eventId: string, lines: CartLine[]) => void;
  clearCart: () => void;
  /** Answers to the event's checkout questions (guest "Additional Information" step). */
  setCartAnswers: (answers: CheckoutAnswers) => void;
  addAddress: (a: DeliveryAddress) => void;
  updateAddress: (index: number, a: DeliveryAddress) => void;
  /** `discount` is a promo fraction (0.1 = 10% off the ticket subtotal). */
  placeOrder: (address?: DeliveryAddress, discount?: number, promo?: string) => Order | null;

  addPost: (p: Omit<Post, "id" | "createdAt" | "likes" | "comments" | "shares" | "saves">) => Post;
  addComment: (postId: string, text: string, parentId?: string) => void;
  /** Adds a post (e.g. an organization/profile gallery item) if it isn't in the feed yet. */
  ensurePost: (p: Post) => void;

  sendMessage: (conversationId: string, text: string, attachment?: Message["attachment"]) => void;
  markConversationRead: (conversationId: string) => void;
  startConversation: (participantId: string, name: string, avatar?: string) => string;

  addOrganization: (o: Organization) => void;
  updateOrganization: (id: string, patch: Partial<Organization>) => void;
  setDraft: (d: DraftEvent | null) => void;
  patchDraft: (patch: Partial<DraftEvent>) => void;
  publishDraft: (status?: EventItem["status"]) => EventItem | null;
  updateEvent: (id: string, patch: Partial<EventItem>) => void;
  /** Door Sales: the organizer sells tickets in person; returns the issued order. */
  sellAtDoor: (eventId: string, lines: CartLine[], payment: "cash" | "card") => Order | null;
  deleteEvent: (id: string) => void;

  addRsvp: (r: Omit<Rsvp, "createdAt">) => void;
  cancelRsvp: (eventId: string) => void;
  unlockEvent: (eventId: string) => void;
  requestRefund: (r: Pick<GuestRefund, "orderId" | "eventId" | "reason" | "details">) => GuestRefund;
  setRefundStatus: (id: string, status: GuestRefundStatus) => void;
  addReview: (r: Pick<Review, "eventId" | "organizationId" | "rating" | "text">) => Review;
  respondToInvitation: (id: string, accept: boolean) => void;
  addSmsBlast: (b: Omit<SmsBlast, "id" | "createdAt" | "delivered" | "failed" | "pending" | "status">) => SmsBlast;
  addBoost: (b: Omit<BoostCampaign, "id" | "createdAt" | "impressions" | "clicks" | "status">) => BoostCampaign;
}

const SEED_SMS: SmsBlast[] = [
  {
    id: "sms-1",
    title: "Doors open at 8 PM tonight",
    message: "Doors open at 8 PM tonight at Brooklyn Bridge. Bring your QR ticket and a valid ID. See you there!",
    audience: "current",
    scope: "event",
    eventId: "ev-1",
    consentOnly: true,
    recipients: 1005,
    delivered: 0,
    failed: 0,
    pending: 1005,
    status: "active",
    createdAt: "2026-12-18T15:00:00.000Z",
  },
  {
    id: "sms-2",
    title: "Thanks for coming to Night Bloom",
    message: "Thanks for partying with Night Bloom! Early access to our next event drops Friday — watch this space.",
    audience: "past",
    scope: "all",
    consentOnly: true,
    recipients: 2340,
    delivered: 2298,
    failed: 42,
    pending: 0,
    status: "completed",
    createdAt: "2026-11-30T19:00:00.000Z",
  },
  {
    id: "sms-3",
    title: "50% off VIP — today only",
    message: "50% off VIP for the next 2 hours!!! Reply STOP to opt out.",
    audience: "both",
    scope: "all",
    consentOnly: false,
    recipients: 3100,
    delivered: 0,
    failed: 0,
    pending: 0,
    status: "rejected",
    createdAt: "2026-11-12T12:00:00.000Z",
  },
];
const SEED_BOOSTS: BoostCampaign[] = [
  {
    id: "bst-1",
    eventId: "ev-1",
    days: 7,
    dailyBudget: 25,
    total: 176.79,
    startsAt: "2026-12-15T09:00:00.000Z",
    status: "active",
    impressions: 18420,
    clicks: 1284,
    createdAt: "2026-12-15T09:00:00.000Z",
  },
  {
    id: "bst-2",
    eventId: "ev-3",
    days: 3,
    dailyBudget: 40,
    total: 121.22,
    startsAt: "2026-11-20T09:00:00.000Z",
    status: "completed",
    impressions: 9630,
    clicks: 702,
    createdAt: "2026-11-20T09:00:00.000Z",
  },
];

const DEMO_INVITATION: TeamInvitation = {
  id: "inv-timeless",
  organizationId: "org-timeless",
  organizationName: "Timeless Organizer",
  invitedBy: "Alex Morgan",
  role: "Door Manager",
  status: "pending",
  createdAt: "2026-12-20T18:00:00.000Z",
};
const INVITE_NOTIFICATION = {
  id: "n-invite",
  text: "Alex Morgan invited you to join Timeless Organizer as a Door Manager.",
  read: false,
  at: "2026-12-20T18:00:00.000Z",
  href: `/team-invitation/${DEMO_INVITATION.id}`,
};

const DEMO_USER: User = {
  id: "me",
  firstName: "Jon",
  lastName: "Snow",
  email: "jon@nest.app",
  phone: "+1 555 010 2030",
  avatar: "/images/avatars/a1.png",
  cover: "/images/posters/crowd.jpg",
  title: "Event Manager",
  bio: "It Is A Long Established Fact That A Reader Will Be Distracted By The Readable Content Of A Page When Looking At Its Layout.",
  location: { address: "Huston's Texas", city: "Houston", country: "USA" },
  rating: 4.0,
  verified: true,
  role: "guest",
  stats: { posts: 845, followers: 15700, followings: 256 },
};

export const useNest = create<NestState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      user: null,
      role: "guest",
      onboarded: false,
      interests: [],
      favorites: [],
      following: ["u-kesha"],
      followers: ["u-shanaya", "u-angelina", "u-natasha", "u-jane", "u-katty", "u-johnny", "u-rose"],
      followRequests: ["u-tolan", "u-robert"],
      savedPosts: [],
      likedPosts: [],
      currentLocation: "",
      notifications: [
        { id: "n-1", text: "Your VIP ticket for NY Rap Music Fest is confirmed.", read: false, at: new Date().toISOString() },
        { id: "n-2", text: "Night Bloom posted a new event near you.", read: false, at: new Date().toISOString() },
        INVITE_NOTIFICATION,
      ],
      cart: null,
      addresses: [],
      orders: [],
      events: EVENTS,
      posts: POSTS,
      comments: COMMENTS,
      conversations: CONVERSATIONS,
      messages: MESSAGES,
      organizations: ORGANIZATIONS,
      draft: null,
      rsvps: [],
      unlockedEvents: [],
      refundRequests: [],
      reviews: [],
      doorOrders: [],
      invitations: [DEMO_INVITATION],
      smsBlasts: SEED_SMS,
      boosts: SEED_BOOSTS,

      setHydrated: () => set({ hydrated: true }),
      setRole: (role) => set({ role }),
      signIn: (email, role) =>
        set((s) => ({
          user: { ...(s.user ?? DEMO_USER), email, role: role ?? s.role },
          role: role ?? s.role,
        })),
      signUp: (u) =>
        set((s) => ({
          user: {
            ...DEMO_USER,
            ...u,
            id: "me",
            role: s.role,
            avatar: u.avatar ?? DEMO_USER.avatar,
          } as User,
          onboarded: false,
        })),
      signOut: () => set({ user: null, onboarded: false, cart: null }),
      updateUser: (patch) => set((s) => ({ user: s.user ? { ...s.user, ...patch } : s.user })),
      setOnboarded: (v) => set({ onboarded: v }),
      setInterests: (v) => set({ interests: v }),
      toggleFavorite: (id) =>
        set((s) => ({
          favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id],
        })),
      toggleFollow: (id) =>
        set((s) => ({
          following: s.following.includes(id) ? s.following.filter((x) => x !== id) : [...s.following, id],
        })),
      removeFollower: (id) => set((s) => ({ followers: s.followers.filter((x) => x !== id) })),
      acceptRequest: (id) =>
        set((s) => ({
          followRequests: s.followRequests.filter((x) => x !== id),
          followers: s.followers.includes(id) ? s.followers : [...s.followers, id],
        })),
      declineRequest: (id) => set((s) => ({ followRequests: s.followRequests.filter((x) => x !== id) })),
      toggleSave: (id) =>
        set((s) => ({
          savedPosts: s.savedPosts.includes(id) ? s.savedPosts.filter((x) => x !== id) : [...s.savedPosts, id],
        })),
      toggleLike: (id) =>
        set((s) => {
          const liked = s.likedPosts.includes(id);
          return {
            likedPosts: liked ? s.likedPosts.filter((x) => x !== id) : [...s.likedPosts, id],
            posts: s.posts.map((p) => (p.id === id ? { ...p, likes: p.likes + (liked ? -1 : 1) } : p)),
          };
        }),
      setCurrentLocation: (currentLocation) => set({ currentLocation }),
      markNotificationsRead: () =>
        set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),

      setCart: (eventId, lines) =>
        set((s) => ({
          cart: {
            eventId,
            lines: lines.filter((l) => l.qty > 0),
            // keep answers only while the guest stays on the same event
            answers: s.cart?.eventId === eventId ? s.cart.answers : undefined,
          },
        })),
      setCartAnswers: (answers) => set((s) => (s.cart ? { cart: { ...s.cart, answers } } : {})),
      clearCart: () => set({ cart: null }),
      addAddress: (a) =>
        set((s) => ({
          addresses: a.isDefault
            ? [a, ...s.addresses.map((x) => ({ ...x, isDefault: false }))]
            : [...s.addresses, a],
        })),
      updateAddress: (index, a) =>
        set((s) => ({
          addresses: s.addresses.map((x, i) => (i === index ? a : a.isDefault ? { ...x, isDefault: false } : x)),
        })),
      placeOrder: (address, discount = 0, promo) => {
        const s = get();
        if (!s.cart || !s.cart.lines.length) return null;
        const ev = s.events.find((e) => e.id === s.cart!.eventId);
        if (!ev) return null;
        const tickets = s.cart.lines.map((l) => {
          const tt = ev.ticketTypes.find((t) => t.id === l.ticketTypeId)!;
          return {
            id: uid("tk"),
            ticketTypeId: tt.id,
            ticketTypeName: tt.name,
            qty: l.qty,
            unitPrice: tt.price,
            code: ticketCode(),
          };
        });
        const totals = orderTotals(ev, s.cart.lines, discount);
        const order: Order = {
          id: uid("ord"),
          eventId: ev.id,
          tickets,
          tax: totals.tax,
          total: totals.total,
          fees: totals.fees.length ? totals.fees : undefined,
          answers: s.cart.answers,
          channel: "online",
          promo,
          createdAt: new Date().toISOString(),
          address,
        };
        // count the redemption on the organizer's promo code
        const events = promo
          ? s.events.map((e) =>
              e.id === ev.id && e.promoCodes
                ? {
                    ...e,
                    promoCodes: e.promoCodes.map((p) =>
                      p.code === promo
                        ? { ...p, uses: p.uses + 1, revenue: (p.revenue ?? 0) + totals.total, discounted: (p.discounted ?? 0) + totals.discountAmt }
                        : p,
                    ),
                  }
                : e,
            )
          : s.events;
        set({ orders: [order, ...s.orders], cart: null, events });
        return order;
      },

      addPost: (p) => {
        const post: Post = {
          ...p,
          id: uid("p"),
          createdAt: new Date().toISOString(),
          likes: 0,
          comments: 0,
          shares: 0,
          saves: 0,
        };
        set((s) => ({ posts: [post, ...s.posts] }));
        return post;
      },
      ensurePost: (p) => set((s) => (s.posts.some((x) => x.id === p.id) ? {} : { posts: [...s.posts, p] })),
      addComment: (postId, text, parentId) =>
        set((s) => {
          const me = s.user;
          const c: Comment = {
            id: uid("c"),
            postId,
            authorId: me?.id ?? "me",
            authorName: me ? `${me.firstName} ${me.lastName}` : "You",
            authorAvatar: me?.avatar,
            text,
            createdAt: new Date().toISOString(),
            likes: 0,
          };
          const comments = parentId
            ? s.comments.map((x) => (x.id === parentId ? { ...x, replies: [...(x.replies ?? []), c] } : x))
            : [...s.comments, c];
          return {
            comments,
            posts: s.posts.map((p) => (p.id === postId ? { ...p, comments: p.comments + 1 } : p)),
          };
        }),

      sendMessage: (conversationId, text, attachment) => {
        const now = new Date().toISOString();
        const msg: Message = { id: uid("m"), conversationId, senderId: "me", text, attachment, createdAt: now, read: false };
        set((s) => ({
          messages: [...s.messages, msg],
          conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, lastAt: "Just now" } : c)),
        }));
        // simulated reply from the other participant
        const conv = get().conversations.find((c) => c.id === conversationId);
        if (conv) {
          setTimeout(() => {
            const reply: Message = {
              id: uid("m"),
              conversationId,
              senderId: conv.participantId,
              text: AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)],
              createdAt: new Date().toISOString(),
            };
            set((s) => ({
              messages: s.messages.map((m) => (m.id === msg.id ? { ...m, read: true } : m)).concat(reply),
            }));
          }, 1400);
        }
      },
      markConversationRead: (id) =>
        set((s) => ({ conversations: s.conversations.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) })),
      startConversation: (participantId, name, avatar) => {
        const existing = get().conversations.find((c) => c.participantId === participantId);
        if (existing) return existing.id;
        const conv: Conversation = {
          id: uid("cv"),
          participantId,
          name,
          subtitle: "New conversation",
          avatar,
          online: true,
          unread: 0,
          lastAt: "Now",
        };
        set((s) => ({ conversations: [conv, ...s.conversations] }));
        return conv.id;
      },

      addOrganization: (o) => set((s) => ({ organizations: [o, ...s.organizations] })),
      updateOrganization: (id, patch) =>
        set((s) => ({ organizations: s.organizations.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),
      setDraft: (draft) => set({ draft }),
      patchDraft: (patch) =>
        set((s) => ({ draft: s.draft ? { ...s.draft, ...patch } : { id: uid("draft"), ...patch } })),
      publishDraft: (status = "live") => {
        const s = get();
        const d = s.draft;
        if (!d) return null;
        const org = s.organizations.find((o) => o.id === d.organizationId) ?? s.organizations[0];
        const ev: EventItem = {
          id: d.id.startsWith("ev-") ? d.id : uid("ev"),
          title: d.title ?? "Untitled Event",
          category: d.category ?? "Music",
          subtitle: d.subtitle ?? d.category ?? "Event",
          tagline: d.tagline,
          description: d.description ?? "",
          faqs: d.faqs,
          rules: d.rules,
          dressCode: d.dressCode,
          parking: d.parking,
          cover: d.cover ?? d.flyer ?? "/images/posters/party.jpg",
          flyer: d.flyer,
          gallery: d.gallery ?? [],
          organizationId: org?.id ?? "org-nightbloom",
          organizerName: org?.name ?? "Night Bloom",
          organizerLogo: org?.logo,
          organizerRating: org?.rating ?? 4.6,
          organizerRatingCount: org?.ratingCount ?? "3k+",
          startDate: d.startDate ?? new Date().toISOString().slice(0, 10),
          endDate: d.endDate ?? d.startDate ?? new Date().toISOString().slice(0, 10),
          startTime: d.startTime ?? "22:00",
          endTime: d.endTime ?? "04:00",
          venue: d.venue ?? "",
          location: d.location ?? { address: "" },
          price: d.ticketTypes?.[0]?.price ?? 0,
          guests: 0,
          ticketTypes: d.ticketTypes ?? [],
          attendance: d.attendance ?? "ticketed",
          visibility: d.visibility ?? "public",
          password: d.password,
          guestList: d.guestList,
          ticketGroups: d.ticketGroups,
          ticketRules: d.ticketRules,
          fees: d.fees,
          questions: d.questions,
          confirmationMessage: d.confirmationMessage,
          invitedGuests: d.visibility === "invite-only" ? d.invitedGuests : undefined,
          doorSales: d.doorSales,
          validity: d.validity,
          promoCodes: d.promoCodes,
          trackingLinks: d.trackingLinks,
          status,
          boosted: d.boosted,
          ownerId: "me",
          createdAt: new Date().toISOString(),
        };
        const exists = s.events.some((e) => e.id === ev.id);
        set({
          events: exists ? s.events.map((e) => (e.id === ev.id ? ev : e)) : [ev, ...s.events],
          draft: null,
        });
        return ev;
      },
      updateEvent: (id, patch) => set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      sellAtDoor: (eventId, lines, payment) => {
        const s = get();
        const ev = s.events.find((e) => e.id === eventId);
        const sold = lines.filter((l) => l.qty > 0);
        if (!ev || !sold.length) return null;
        const tickets = sold.map((l) => {
          const tt = ev.ticketTypes.find((t) => t.id === l.ticketTypeId)!;
          return { id: uid("tk"), ticketTypeId: tt.id, ticketTypeName: tt.name, qty: l.qty, unitPrice: tt.price, code: ticketCode() };
        });
        const totals = orderTotals(ev, sold);
        const order: Order = {
          id: uid("door"),
          eventId,
          tickets,
          tax: totals.tax,
          total: totals.total,
          fees: totals.fees.length ? totals.fees : undefined,
          channel: "door",
          payment,
          createdAt: new Date().toISOString(),
        };
        const qty = totals.quantity;
        set({
          doorOrders: [order, ...s.doorOrders],
          events: s.events.map((e) => (e.id === eventId ? { ...e, guests: e.guests + qty } : e)),
        });
        return order;
      },
      deleteEvent: (id) => set((s) => ({ events: s.events.filter((e) => e.id !== id) })),

      addRsvp: (r) =>
        set((s) => {
          const ev = s.events.find((e) => e.id === r.eventId);
          return {
            rsvps: [{ ...r, createdAt: new Date().toISOString() }, ...s.rsvps.filter((x) => x.eventId !== r.eventId)],
            events: s.events.map((e) => (e.id === r.eventId ? { ...e, guests: e.guests + 1 } : e)),
            notifications: [
              {
                id: uid("n"),
                text: `Your RSVP for ${ev?.title ?? "the event"} has been confirmed. See you at the event!`,
                read: false,
                at: new Date().toISOString(),
              },
              ...s.notifications,
            ],
          };
        }),
      cancelRsvp: (eventId) =>
        set((s) => ({
          rsvps: s.rsvps.filter((x) => x.eventId !== eventId),
          events: s.events.map((e) => (e.id === eventId ? { ...e, guests: Math.max(0, e.guests - 1) } : e)),
        })),
      unlockEvent: (eventId) =>
        set((s) => (s.unlockedEvents.includes(eventId) ? {} : { unlockedEvents: [...s.unlockedEvents, eventId] })),
      requestRefund: (r) => {
        const req: GuestRefund = { ...r, id: uid("rf"), status: "pending", createdAt: new Date().toISOString() };
        set((s) => ({ refundRequests: [req, ...s.refundRequests.filter((x) => x.orderId !== r.orderId)] }));
        return req;
      },
      setRefundStatus: (id, status) =>
        set((s) => {
          const req = s.refundRequests.find((x) => x.id === id);
          if (!req) return {};
          const title = s.events.find((e) => e.id === req.eventId)?.title ?? "your event";
          return {
            refundRequests: s.refundRequests.map((x) => (x.id === id ? { ...x, status } : x)),
            notifications:
              status === "pending"
                ? s.notifications
                : [
                    {
                      id: uid("n"),
                      text: `Your refund request for ${title} was ${status === "refunded" ? "approved" : "declined"}.`,
                      read: false,
                      at: new Date().toISOString(),
                    },
                    ...s.notifications,
                  ],
          };
        }),
      addReview: (r) => {
        const me = get().user;
        const review: Review = {
          ...r,
          id: uid("rv"),
          authorName: me ? `${me.firstName} ${me.lastName}`.trim() : "Anonymous User",
          authorAvatar: me?.avatar,
          createdAt: new Date().toISOString(),
        };
        set((s) => ({ reviews: [review, ...s.reviews.filter((x) => !(x.eventId === r.eventId && x.authorName === review.authorName))] }));
        return review;
      },
      addSmsBlast: (b) => {
        const blast: SmsBlast = { ...b, id: uid("sms"), delivered: 0, failed: 0, pending: b.recipients, status: "active", createdAt: new Date().toISOString() };
        set((s) => ({ smsBlasts: [blast, ...s.smsBlasts] }));
        return blast;
      },
      addBoost: (b) => {
        const boost: BoostCampaign = { ...b, id: uid("bst"), impressions: 0, clicks: 0, status: "active", createdAt: new Date().toISOString() };
        set((s) => ({
          boosts: [boost, ...s.boosts],
          events: s.events.map((e) => (e.id === b.eventId ? { ...e, boosted: true } : e)),
        }));
        return boost;
      },
      respondToInvitation: (id, accept) =>
        set((s) => {
          const inv = s.invitations.find((x) => x.id === id);
          if (!inv || inv.status !== "pending") return {};
          const me = s.user;
          const member = me && {
            id: uid("tm"),
            name: `${me.firstName} ${me.lastName}`.trim(),
            email: me.email,
            phone: me.phone ?? "",
            role: inv.role,
            avatar: me.avatar,
          };
          return {
            // team members work in the organizer app
            role: accept ? "organizer" : s.role,
            user: accept && s.user ? { ...s.user, role: "organizer" } : s.user,
            invitations: s.invitations.map((x) => (x.id === id ? { ...x, status: accept ? "accepted" : "declined" } : x)),
            notifications: s.notifications.map((n) => (n.href === `/team-invitation/${id}` ? { ...n, read: true } : n)),
            organizations:
              accept && member
                ? s.organizations.map((o) =>
                    o.id === inv.organizationId && !(o.team ?? []).some((m) => m.email === member.email)
                      ? { ...o, team: [...(o.team ?? []), member] }
                      : o,
                  )
                : s.organizations,
          };
        }),
    }),
    {
      name: "nest-webapp",
      version: 3,
      // v1: seed an RSVP event (ev-5) and a password-protected event (ev-2) for the guest flows.
      migrate: (persisted, version) => {
        const st = persisted as Partial<NestState>;
        if (version < 1 && st?.events) {
          st.events = st.events.map((e) =>
            e.id === "ev-5"
              ? { ...e, attendance: "rsvp", price: 0 }
              : e.id === "ev-2"
                ? { ...e, visibility: "password", password: e.password ?? "nest2026" }
                : e,
          );
        }
        // v2: wizard extras (groups, rules, fees, questions, confirmation) + VIP sub-tiers on the demo event.
        if (version < 2 && st?.events) {
          st.events = st.events.map((e) => {
            if (e.id !== "ev-1") return e;
            const ids = new Set(e.ticketTypes.map((t) => t.id));
            return {
              ...EV1_EXTRAS,
              ...e,
              ticketTypes: [...e.ticketTypes, ...VIP_TIERS.filter((t) => !ids.has(t.id))],
            };
          });
        }
        if (version < 2 && st && !st.doorOrders) st.doorOrders = [];
        if (version < 2 && st && !st.smsBlasts) st.smsBlasts = SEED_SMS;
        if (version < 2 && st && !st.boosts) st.boosts = SEED_BOOSTS;
        if (version < 2 && st && !st.invitations) {
          st.invitations = [DEMO_INVITATION];
          st.notifications = [...(st.notifications ?? []), INVITE_NOTIFICATION];
        }
        // v3: the demo team invite moved from the user's own org (Night Bloom) to Timeless Organizer.
        if (version < 3 && st?.invitations) {
          const old = st.invitations.find((x) => x.id === "inv-nightbloom");
          if (old && old.status === "pending") {
            st.invitations = [DEMO_INVITATION, ...st.invitations.filter((x) => x.id !== "inv-nightbloom")];
            st.notifications = (st.notifications ?? []).map((n) => (n.id === INVITE_NOTIFICATION.id ? INVITE_NOTIFICATION : n));
          }
        }
        return st as NestState;
      },
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => {
        const { hydrated, ...rest } = s;
        void hydrated;
        return rest;
      },
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);

export const useCurrentUser = () => useNest((s) => s.user);
