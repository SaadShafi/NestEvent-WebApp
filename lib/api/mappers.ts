/**
 * Converts between API DTOs (cents, ISO UTC, snake_case enums) and the UI types in lib/types.ts
 * (dollars, local date + time strings, the app's own enums), so screens keep their design.
 */
import { socialsFromApi } from "../socials";
import { fromCents, toCents } from "./client";
import type * as T from "./types";
import type {
  CheckoutFee,
  CheckoutQuestion,
  Comment,
  Conversation,
  EventItem,
  EventStatus,
  EventVisibility,
  Message,
  Order,
  OrderTicket,
  Organization,
  Post,
  PromoCode,
  Review,
  TeamMember,
  TicketGroup,
  TicketRule,
  TicketType,
  TrackingLink,
  User,
  ValidityRule,
} from "../types";

const FALLBACK_COVER = "/images/posters/party.jpg";

// ---------------------------------------------------------------- dates

export const localTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** ISO instant → { date: "YYYY-MM-DD", time: "HH:MM" } in the given IANA time zone. */
export function splitIso(iso: string | undefined, tz?: string) {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
  } catch {
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
}

/** Offset in minutes of `tz` from UTC at the given instant. */
function tzOffset(tz: string, at: Date) {
  try {
    const p = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(at);
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
    return (asUtc - at.getTime()) / 60_000;
  } catch {
    return -at.getTimezoneOffset();
  }
}

/** Local "YYYY-MM-DD" + "HH:MM" in `tz` → ISO UTC string. */
export function joinLocal(date: string, time = "00:00", tz = localTz()): string | undefined {
  if (!date) return undefined;
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  if (!y || !m || !d) return undefined;
  const guess = new Date(Date.UTC(y, m - 1, d, hh || 0, mm || 0));
  const off = tzOffset(tz, guess);
  return new Date(guess.getTime() - off * 60_000).toISOString();
}

// ---------------------------------------------------------------- enums

export const visibilityFromApi = (v: T.EventVisibilityDto): EventVisibility => (v === "invite_only" ? "invite-only" : v);
export const visibilityToApi = (v: EventVisibility | undefined): T.EventVisibilityDto | undefined =>
  v === "invite-only" ? "invite_only" : v;

export function statusFromApi(ev: Pick<T.EventDto, "status" | "endAt">): EventStatus {
  if (ev.status === "draft" || ev.status === "pending_review") return "draft";
  if (ev.status === "completed" || ev.status === "cancelled") return "past";
  if (ev.endAt && new Date(ev.endAt).getTime() < Date.now()) return "past";
  return "live";
}

const fmtCount = (n?: number) => (n == null ? undefined : n >= 1000 ? `${Math.round(n / 100) / 10}k+` : String(n));

// ---------------------------------------------------------------- events

export function ticketTypeFromApi(t: T.TicketTypeDto, tz?: string): TicketType {
  const ends = splitIso(t.salesEndAt, tz);
  const starts = splitIso(t.salesStartAt, tz);
  return {
    id: t.id,
    name: t.name,
    price: fromCents(t.price),
    allInPrice: t.allInPrice != null ? fromCents(t.allInPrice) : undefined,
    quantity: t.quantity,
    sold: t.sold,
    available: t.available,
    minPerOrder: t.minPerOrder,
    maxPerOrder: t.maxPerOrder,
    ageRestriction: t.ageRestriction === "none" ? undefined : t.ageRestriction,
    description: t.description,
    accessArea: t.accessArea,
    notes: t.checkoutNote,
    startTime: t.salesStartAt ? `${starts.date}T${starts.time}` : undefined,
    endTime: t.salesEndAt ? `${ends.date}T${ends.time}` : undefined,
    saleEnds: t.salesEndAt ? ends.date : undefined,
    status: t.status,
    lockReason: t.lockReason,
    hidden: t.hidden,
    isGuestList: t.isGuestList,
    enabled: t.enabled,
  };
}

export function ticketTypeToApi(t: TicketType, tz = localTz()): T.TicketTypeInput {
  const at = (v?: string) => (v ? (v.includes("T") ? joinLocal(v.slice(0, 10), v.slice(11, 16), tz) : joinLocal(v, "23:59", tz)) : undefined);
  const age = t.ageRestriction === "18+" || t.ageRestriction === "21+" ? t.ageRestriction : "none";
  const area = (["general", "vip", "backstage", "custom"] as const).find((a) => a === t.accessArea?.toLowerCase());
  return {
    name: t.name,
    price: toCents(t.price || 0),
    quantity: Math.max(1, Math.round(t.quantity || 1)),
    minPerOrder: t.minPerOrder || 1,
    maxPerOrder: t.maxPerOrder || 10,
    ageRestriction: age,
    description: t.description || undefined,
    accessArea: area ?? (t.accessArea ? "custom" : undefined),
    checkoutNote: t.notes || undefined,
    salesStartAt: at(t.startTime),
    salesEndAt: at(t.endTime ?? t.saleEnds),
    hidden: t.hidden,
    isGuestList: t.isGuestList,
  };
}

export const feeFromApi = (f: T.CustomFeeDto): CheckoutFee => ({
  id: f.id,
  name: f.name,
  kind: f.type === "fixed" ? "fixed" : "percent",
  amount: f.type === "fixed" ? fromCents(f.amount) : f.amount,
  applyTo: f.scope === "entire_event" ? "event" : "tickets",
  ticketIds: f.ticketTypeIds,
  enabled: f.active,
});
export const feeToApi = (f: CheckoutFee): T.CustomFeeInput => ({
  name: f.name,
  type: f.kind === "fixed" ? "fixed" : "percentage",
  amount: f.kind === "fixed" ? toCents(f.amount) : Math.round(f.amount * 100) / 100,
  scope: f.applyTo === "event" ? "entire_event" : "ticket_types",
  ticketTypeIds: f.applyTo === "event" ? [] : f.ticketIds ?? [],
  active: f.enabled,
});

const Q_FROM: Record<T.QuestionTypeDto, CheckoutQuestion["type"]> = {
  text: "text",
  single_select: "single",
  multi_select: "multi",
  file_upload: "file",
};
const Q_TO: Record<CheckoutQuestion["type"], T.QuestionTypeDto> = {
  text: "text",
  single: "single_select",
  multi: "multi_select",
  file: "file_upload",
};
export const questionFromApi = (q: T.CheckoutQuestionDto): CheckoutQuestion => ({
  id: q.id,
  label: q.question,
  type: Q_FROM[q.type] ?? "text",
  options: q.options?.length ? q.options : undefined,
  required: q.required,
});
export const questionToApi = (q: CheckoutQuestion, sortOrder?: number): T.CheckoutQuestionInput => ({
  question: q.label,
  type: Q_TO[q.type],
  options: q.type === "single" || q.type === "multi" ? q.options ?? [] : undefined,
  required: q.required,
  sortOrder,
});

export const groupFromApi = (g: T.TicketGroupDto): TicketGroup => ({
  id: g.id,
  name: g.name,
  description: g.description,
  visible: g.visibility === "visible",
  ticketIds: g.ticketTypeIds,
});
export const groupToApi = (g: TicketGroup): T.TicketGroupInput => ({
  name: g.name,
  description: g.description,
  visibility: g.visible ? "visible" : "hidden",
  ticketTypeIds: g.ticketIds,
});

export const ruleFromApi = (r: T.TicketRuleDto): TicketRule => ({
  id: r.id,
  ticketId: r.controlledTicketTypeId,
  dependsOnId: r.dependsOnTicketTypeId,
  condition: r.condition === "sells_out" ? "sells-out" : "limit",
  enabled: r.active,
});
export const ruleToApi = (r: TicketRule): T.TicketRuleInput => ({
  controlledTicketTypeId: r.ticketId,
  dependsOnTicketTypeId: r.dependsOnId,
  condition: r.condition === "sells-out" ? "sells_out" : "cant_buy_until",
  active: r.enabled,
});

export function validityFromApi(v: T.TicketValidityConfigDto | undefined, tz?: string): EventItem["validity"] {
  if (!v) return undefined;
  return {
    enabled: v.enabled,
    rules: v.rules.map<ValidityRule>((r) => {
      const from = splitIso(r.startAt, tz);
      const until = splitIso(r.endAt, tz);
      return {
        id: r.id,
        ticketId: r.ticketTypeId,
        type: r.type === "date_time" ? "datetime" : r.type === "date_only" ? "date" : "duration",
        from: r.startAt ? (r.type === "date_only" ? from.date : `${from.date}T${from.time}`) : undefined,
        until: r.endAt ? (r.type === "date_only" ? until.date : `${until.date}T${until.time}`) : undefined,
        hours: r.durationMinutes != null ? r.durationMinutes / 60 : undefined,
      };
    }),
  };
}
export function validityToApi(v: NonNullable<EventItem["validity"]>, tz = localTz()): T.TicketValidityInput {
  const iso = (s?: string, endOfDay = false) =>
    s ? (s.includes("T") ? joinLocal(s.slice(0, 10), s.slice(11, 16), tz) : joinLocal(s, endOfDay ? "23:59" : "00:00", tz)) : undefined;
  return {
    enabled: v.enabled,
    rules: v.rules.map((r) => ({
      ticketTypeId: r.ticketId,
      type: r.type === "datetime" ? "date_time" : r.type === "date" ? "date_only" : "duration",
      startAt: r.type === "duration" ? undefined : iso(r.from),
      endAt: r.type === "duration" ? undefined : iso(r.until, true),
      durationMinutes: r.type === "duration" ? Math.round((r.hours ?? 0) * 60) : undefined,
    })),
  };
}

export function eventFromApi(ev: T.EventDto): EventItem {
  const tz = ev.timezone || localTz();
  const s = splitIso(ev.startAt, tz);
  const en = splitIso(ev.endAt, tz);
  const org = ev.organization;
  const rating = org?.rating?.avg ?? ev.rating?.avg ?? undefined;
  const ticketTypes = ev.ticketTypes.map((t) => ticketTypeFromApi(t, tz));
  return {
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    category: ev.category ?? "",
    subtitle: ev.genre || ev.category,
    tagline: ev.tagline,
    description: ev.description ?? "",
    faqs: ev.faqs,
    rules: ev.rules,
    dressCode: ev.dressCode,
    parking: ev.parking,
    genre: ev.genre,
    lineup: ev.lineup,
    cover: ev.cover || ev.flyer || ev.gallery?.[0] || FALLBACK_COVER,
    flyer: ev.flyer,
    gallery: ev.gallery ?? [],
    organizationId: ev.organizationId,
    organizerName: org?.name ?? "",
    organizerLogo: org?.logo,
    organizerRating: rating ?? undefined,
    organizerRatingCount: fmtCount(org?.rating?.count ?? undefined),
    startDate: s.date,
    endDate: en.date || s.date,
    startTime: s.time,
    endTime: en.time,
    startAt: ev.startAt,
    endAt: ev.endAt,
    timezone: tz,
    venue: ev.venueName ?? "",
    location: {
      address: ev.location?.address ?? ev.venueName ?? "",
      city: ev.location?.city,
      country: ev.location?.country,
      zipcode: ev.location?.zipcode,
      lat: ev.location?.lat,
      lng: ev.location?.lng,
    },
    price: fromCents(ev.priceFrom),
    guests: ev.stats?.attendees ?? ev.stats?.ticketsSold ?? 0,
    ticketTypes,
    attendance: ev.attendance,
    visibility: visibilityFromApi(ev.visibility),
    unlocked: ev.unlocked,
    guestList: ev.guestList,
    status: statusFromApi(ev),
    apiStatus: ev.status,
    boosted: ev.boosted,
    createdAt: ev.createdAt,
    ticketGroups: ev.ticketGroups?.map(groupFromApi),
    ticketRules: ev.ticketRules?.map(ruleFromApi),
    fees: ev.customFees?.map(feeFromApi),
    questions: ev.checkoutQuestions?.map(questionFromApi),
    confirmationMessage: ev.confirmationMessage,
    doorSales: ev.doorSales
      ? {
          enabled: !!ev.doorSales.enabled,
          ticketIds: ev.doorSales.ticketTypeIds?.length ? ev.doorSales.ticketTypeIds : ticketTypes.map((t) => t.id),
          payment: ev.doorSales.tender ?? "both",
          issuance: "qr",
        }
      : undefined,
    validity: validityFromApi(ev.ticketValidity, tz),
    version: ev.version,
    feePayer: ev.feePayer,
    terms: ev.terms ? { version: ev.terms.version, body: ev.terms.body } : undefined,
    favorited: !!ev.viewer?.favorited,
    rating: ev.rating?.avg ?? null,
    ratingCount: ev.rating?.count,
  };
}

/** Wizard draft / edited event → PATCH/POST body. Sub-resources (fees, groups, rules…) are synced separately. */
export function eventToApi(d: Partial<EventItem>, categoryKey?: (label: string) => string | undefined): T.EventInput {
  const tz = d.timezone || localTz();
  const startAt = d.startDate ? joinLocal(d.startDate, d.startTime || "00:00", tz) : undefined;
  let endAt = d.endDate || d.startDate ? joinLocal(d.endDate || d.startDate!, d.endTime || d.startTime || "23:59", tz) : undefined;
  // "22:00 → 04:00" on the same date means the event ends the next morning
  if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
    endAt = new Date(new Date(endAt).getTime() + 24 * 3600_000).toISOString();
  }
  const loc = d.location;
  return {
    title: d.title,
    tagline: d.tagline || undefined,
    description: d.description || undefined,
    category: d.category ? categoryKey?.(d.category) ?? d.category : undefined,
    genre: d.genre || (d.subtitle && d.subtitle !== d.category ? d.subtitle : undefined),
    lineup: d.lineup || undefined,
    faqs: d.faqs || undefined,
    rules: d.rules || undefined,
    dressCode: d.dressCode || undefined,
    parking: d.parking || undefined,
    cover: isRemote(d.cover) ? d.cover : isRemote(d.flyer) ? d.flyer : undefined,
    flyer: isRemote(d.flyer) ? d.flyer : undefined,
    gallery: d.gallery?.filter(isRemote),
    startAt,
    endAt,
    timezone: tz,
    venueName: d.venue || undefined,
    location: loc
      ? { address: loc.address || undefined, city: loc.city, country: loc.country, zipcode: loc.zipcode, lat: loc.lat, lng: loc.lng }
      : undefined,
    visibility: visibilityToApi(d.visibility),
    password: d.visibility === "password" ? d.password : undefined,
    attendance: d.attendance,
    guestList: d.guestList
      ? {
          enabled: d.guestList.enabled,
          capacity: d.guestList.capacity,
          eligibility: d.guestList.eligibility as T.GuestListDto["eligibility"],
          contactCapture: d.guestList.contactCapture as T.GuestListDto["contactCapture"],
          marketingConsent: d.guestList.marketingConsent as T.GuestListDto["marketingConsent"],
        }
      : undefined,
    confirmationMessage: d.confirmationMessage,
    feePayer: d.feePayer,
    doorSales: d.doorSales
      ? { enabled: d.doorSales.enabled, ticketTypeIds: d.doorSales.ticketIds, tender: d.doorSales.payment }
      : undefined,
    currency: "USD",
  };
}

/** Only http(s) URLs are accepted by the API (local blob:/data: previews and /public paths are not). */
export const isRemote = (u?: string): u is string => !!u && /^https?:\/\//.test(u);

// ---------------------------------------------------------------- users & organizations

export function userFromApi(u: T.MeDto | T.PublicUserDto, role?: User["role"]): User {
  const me = u as Partial<T.MeDto>;
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName,
    email: me.email ?? "",
    phone: me.phone,
    avatar: u.avatarType === "video" ? u.avatarPoster ?? u.avatar : u.avatar,
    cover: u.cover,
    title: u.title,
    bio: u.bio,
    location: u.location ? { address: u.location.address ?? u.location.city ?? "", ...u.location } : undefined,
    social: socialsFromApi(u.socials),
    interests: u.interests,
    verified: u.verified,
    role: role ?? (me.preferredMode === "host" ? "organizer" : "guest"),
    stats: { posts: u.stats?.posts ?? 0, followers: u.stats?.followers ?? 0, followings: u.stats?.following ?? 0 },
  };
}

export function orgFromApi(o: T.OrganizationDto, team?: T.MemberDto[]): Organization {
  return {
    id: o.id,
    name: o.name,
    type: o.type,
    description: o.description,
    categories: o.categories ?? [],
    logo: o.logo,
    cover: o.cover,
    email: o.email,
    phone: o.phone,
    social: socialsFromApi(o.socials),
    location: o.location ? { address: o.location.address ?? o.location.city ?? "", ...o.location } : undefined,
    rating: o.rating?.avg ?? undefined,
    ratingCount: fmtCount(o.rating?.count),
    followers: fmtCount(o.stats?.followers),
    verified: o.verified,
    ownerId: o.ownerId,
    team: team?.filter((m) => m.role !== "owner").map(memberFromApi),
  };
}

export const memberFromApi = (m: T.MemberDto): TeamMember & { apiRole: T.OrgRole; kind: "member" | "invite"; canSellAtDoor: boolean } => ({
  id: m.id,
  name: m.name,
  email: m.email,
  phone: m.phone ?? "",
  role: m.role === "door_manager" ? "Door Manager" : "Event Manager",
  avatar: m.avatar,
  apiRole: m.role,
  kind: m.kind,
  canSellAtDoor: m.canSellAtDoor,
});

// ---------------------------------------------------------------- orders & tickets

export function orderFromApi(o: T.OrderDto, tickets?: T.TicketDto[]): Order {
  const list = tickets ?? o.tickets;
  const issued: OrderTicket[] = list?.length
    ? list.map((t) => ({
        id: t.id,
        ticketTypeId: t.ticketTypeId,
        ticketTypeName: t.ticketTypeName,
        qty: 1,
        unitPrice: fromCents(t.price),
        code: t.code,
        qrPayload: t.qrPayload,
        status: t.status,
        holderName: t.holderName,
        validity: t.validity as OrderTicket["validity"],
        scannedAt: t.scannedAt,
      }))
    : o.lines.map((l) => ({
        id: `${o.id}-${l.ticketTypeId}`,
        ticketTypeId: l.ticketTypeId,
        ticketTypeName: l.name,
        qty: l.qty,
        unitPrice: fromCents(l.unitPrice),
        code: o.orderNumber,
      }));
  const buyerName = o.buyer?.name ?? [o.buyer?.firstName, o.buyer?.lastName].filter(Boolean).join(" ");
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    eventId: o.eventId,
    tickets: issued,
    total: fromCents(o.total),
    tax: fromCents(o.tax),
    discount: fromCents(o.discount),
    promo: o.promoCode,
    fees: o.customFees?.map((f) => ({ name: f.name, amount: fromCents(f.amount) })),
    feeLines: o.feeLines?.map((f) => ({ key: f.key, label: f.label, amount: fromCents(f.amount) })),
    refundedAmount: fromCents(o.refundedAmount),
    channel: o.source === "door" ? "door" : "online",
    payment: o.door?.tender,
    status: o.status,
    source: o.source,
    confirmationMessage: o.confirmationMessage,
    buyer: o.buyer ? { name: buyerName || o.buyer.email, email: o.buyer.email, phone: o.buyer.phone, avatar: o.buyer.avatar } : undefined,
    event: o.event ? { title: o.event.title, cover: o.event.cover, startAt: o.event.startAt } : undefined,
    createdAt: o.createdAt,
    answers: o.answers?.reduce<Record<string, string | string[]>>((acc, a) => {
      acc[a.questionId] = a.values?.length ? a.values : a.text ?? (a.fileName ? a.fileName : "");
      return acc;
    }, {}),
  };
}

/** Group a flat /tickets/me list into one Order per orderId. */
export function ordersFromTickets(list: T.TicketDto[]): Order[] {
  const by = new Map<string, T.TicketDto[]>();
  for (const t of list) by.set(t.orderId, [...(by.get(t.orderId) ?? []), t]);
  return [...by.entries()].map(([orderId, ts]) => ({
    id: orderId,
    orderNumber: ts[0].orderNumber,
    eventId: ts[0].eventId,
    tickets: ts.map((t) => ({
      id: t.id,
      ticketTypeId: t.ticketTypeId,
      ticketTypeName: t.ticketTypeName,
      qty: 1,
      unitPrice: fromCents(t.price),
      code: t.code,
      qrPayload: t.qrPayload,
      status: t.status,
      holderName: t.holderName,
      validity: t.validity as OrderTicket["validity"],
      scannedAt: t.scannedAt,
    })),
    total: ts.reduce((n, t) => n + fromCents(t.price), 0),
    tax: 0,
    createdAt: ts[0].createdAt,
    event: ts[0].event ? { title: ts[0].event.title, cover: ts[0].event.cover, startAt: ts[0].event.startAt } : undefined,
  }));
}

// ---------------------------------------------------------------- reviews

export const reviewFromApi = (r: T.ReviewDto): Review => ({
  id: r.id,
  eventId: r.eventId,
  organizationId: r.organizationId,
  authorName: r.author?.anonymous || !r.author?.name ? "Anonymous User" : r.author.name,
  authorAvatar: r.author?.avatar,
  anonymous: r.author?.anonymous ?? !r.author?.name,
  rating: r.rating,
  text: r.text ?? "",
  createdAt: r.createdAt,
});

// ---------------------------------------------------------------- social

export const postFromApi = (p: T.PostDto): Post => ({
  id: p.id,
  authorId: p.author.id,
  authorName: p.author.name,
  authorAvatar: p.author.avatar,
  createdAt: p.createdAt,
  title: p.event?.title ?? p.location ?? "",
  caption: p.caption ?? "",
  media: p.media.map((m) => ({ url: m.url, type: m.type })),
  likes: p.stats?.likes ?? 0,
  comments: p.stats?.comments ?? 0,
  shares: p.stats?.shares ?? 0,
  saves: p.stats?.saves ?? 0,
  eventId: p.eventId,
  isPublic: p.visibility === "public",
  location: p.location,
  verifiedEvent: p.verifiedEvent,
});

export const commentFromApi = (c: T.CommentDto, replies?: T.CommentDto[]): Comment & { replyCount: number; liked: boolean } => ({
  id: c.id,
  postId: c.postId,
  authorId: c.author.id,
  authorName: c.author.name,
  authorAvatar: c.author.avatar,
  text: c.text,
  createdAt: c.createdAt,
  likes: c.likes,
  replies: replies?.map((r) => commentFromApi(r)),
  replyCount: c.replies,
  liked: c.liked,
});

export function conversationFromApi(c: T.ConversationDto): Conversation {
  const p = c.participant ?? {};
  const name = p.name ?? ([p.firstName, p.lastName].filter(Boolean).join(" ") || "Nest user");
  return {
    id: c.id,
    participantId: p.id ?? "",
    name,
    subtitle: c.lastMessage?.text ?? c.lastMessage?.preview ?? p.title ?? "",
    avatar: p.avatar,
    online: p.online,
    unread: c.unread,
    lastAt: c.lastMessage?.createdAt ?? c.updatedAt,
  };
}

export function messageFromApi(m: T.MessageDto, meId?: string): Message {
  const a = m.attachments?.[0] ?? m.attachment;
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: meId && m.senderId === meId ? "me" : m.senderId,
    text: m.text ?? "",
    attachment: a ? { url: a.url, name: a.name ?? a.kind, type: a.mimeType ?? a.kind } : undefined,
    createdAt: m.createdAt,
    read: !!m.readAt,
  };
}

// ---------------------------------------------------------------- host tools

export function promoFromApi(p: T.PromoCodeDto, tz?: string): PromoCode {
  return {
    id: p.id,
    code: p.code,
    kind: p.discountType === "percentage" ? "percent" : "fixed",
    value: p.discountType === "percentage" ? p.value : fromCents(p.value),
    appliesTo: p.appliesToTicketTypeIds?.length ? "selected" : "all",
    ticketIds: p.appliesToTicketTypeIds,
    usageLimit: p.usageLimit ?? 0,
    perUserLimit: p.perUserLimit ?? 0,
    starts: p.startsAt ? splitIso(p.startsAt, tz).date : "",
    expires: p.expiresAt ? splitIso(p.expiresAt, tz).date : "",
    uses: p.stats?.uses ?? p.stats?.orders ?? 0,
    paused: p.status === "paused",
    revenue: fromCents(p.stats?.revenue),
    discounted: fromCents(p.stats?.discountTotal),
    views: p.stats?.views,
  };
}
export function promoToApi(p: PromoCode, eventId: string, tz = localTz()): T.PromoCodeInput {
  return {
    code: p.code.trim().toUpperCase(),
    discountType: p.kind === "percent" ? "percentage" : "fixed",
    value: p.kind === "percent" ? p.value : toCents(p.value),
    eventId,
    appliesToTicketTypeIds: p.appliesTo === "selected" ? p.ticketIds ?? [] : [],
    usageLimit: p.usageLimit || undefined,
    perUserLimit: p.perUserLimit || undefined,
    startsAt: p.starts ? joinLocal(p.starts, "00:00", tz) : undefined,
    expiresAt: p.expires ? joinLocal(p.expires, "23:59", tz) : undefined,
  };
}

/** API channel → closest legacy UI source (icon fallback for TrackingLink.source). */
const CHANNEL_SOURCE: Partial<Record<T.TrackingChannel, TrackingLink["source"]>> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  snapchat: "Snapchat",
  email: "Email",
  sms: "Message",
  website: "Link",
  influencer: "Community",
  facebook: "Share",
  x: "Share",
  youtube: "Share",
};

export function trackingFromApi(
  l: T.TrackingLinkDto,
): TrackingLink & { active: boolean; deletable: boolean; publishable: boolean; ref: string; channel: T.TrackingChannel; label: string } {
  const channel = l.channel ?? "other";
  return {
    id: l.id,
    name: l.campaign,
    source: CHANNEL_SOURCE[channel] ?? "Other",
    channel,
    label: (l.label ?? "").trim(),
    url: l.url ?? "",
    clicks: l.stats?.clicks ?? 0,
    sales: l.stats?.orders ?? 0,
    revenue: fromCents(l.stats?.revenue),
    createdAt: l.createdAt,
    lastActivity: l.lastActivityAt ?? undefined,
    active: l.active,
    deletable: l.deletable,
    publishable: l.publishable,
    ref: l.ref,
  };
}
