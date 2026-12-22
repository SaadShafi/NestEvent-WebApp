/**
 * Every Nest API endpoint the web app calls (docs/API-WEB.md §4), grouped by tag.
 * Server-to-server routes (Stripe/Twilio webhooks, /health, /e/:slug, /r/:slug/:ref) are not called from the browser.
 */
import { http, newIdempotencyKey, type Pagination } from "./client";
import type * as T from "./types";

const e = encodeURIComponent;
type Page = { page?: number; limit?: number };
type Cursor = { cursor?: string; limit?: number };
/** Password-protected events: unlock token from POST /events/:id/unlock, or the password itself. */
export interface EventAccess { access?: string; password?: string; accessCode?: string }
const accessHeaders = (a?: EventAccess) => ({
  "X-Event-Access": a?.access,
  "X-Event-Password": a?.password,
  "X-Ticket-Access-Code": a?.accessCode,
});
const idem = (key?: string) => ({ "Idempotency-Key": key ?? newIdempotencyKey() });

// ---------------------------------------------------------------- Auth (25)
export const auth = {
  register: (b: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    phone: string;
    displayName?: string;
    mode?: "guest" | "host";
    acceptedTermsVersion?: number;
  }) => http.post<T.AuthResultDto>("/auth/register", b, { noAuth: true }),
  login: (b: { email: string; password: string; deviceId?: string }) =>
    http.post<T.AuthResultDto>("/auth/login", b, { noAuth: true }),
  logout: (refreshToken?: string) => http.post<T.OkDto>("/auth/logout", { refreshToken }),
  logoutAll: () => http.post<T.OkDto>("/auth/logout-all"),
  /** Sign out every other session, keep this one. */
  logoutOthers: () => http.post<{ ok: boolean; revoked: number }>("/auth/logout-others"),
  me: () => http.get<T.MeDto>("/auth/me"),
  refresh: (refreshToken: string, deviceId?: string) =>
    http.post<T.TokensDto>("/auth/refresh", { refreshToken, deviceId }, { noAuth: true }),
  verifyEmail: (email: string, code: string) => http.post<T.OkDto>("/auth/verify-email", { email, code }, { noAuth: true }),
  resendVerification: (email: string) =>
    http.post<{ ok: boolean; cooldownSeconds?: number; sent?: boolean }>("/auth/resend-verification", { email }, { noAuth: true }),
  sendPhoneOtp: (phone: string, purpose: "login" | "register" | "password_reset" | "link") =>
    http.post<T.CodeSentDto>("/auth/phone/send-otp", { phone, purpose }, { noAuth: purpose !== "link" }),
  verifyPhoneOtp: (b: {
    phone: string;
    code: string;
    purpose: "login" | "register" | "password_reset" | "link";
    firstName?: string;
    lastName?: string;
    mode?: "guest" | "host";
    deviceId?: string;
  }) => http.post<T.PhoneOtpResultDto>("/auth/phone/verify-otp", b, { noAuth: b.purpose !== "link" }),
  forgotPassword: (b: { email?: string; phone?: string }) => http.post<T.CodeSentDto>("/auth/forgot-password", b, { noAuth: true }),
  verifyResetCode: (b: { email?: string; phone?: string; code: string }) =>
    http.post<{ resetToken: string; expiresInSeconds: number }>("/auth/password-reset/verify", b, { noAuth: true }),
  resetPassword: (b: { resetToken?: string; actionToken?: string; email?: string; code?: string; newPassword: string }) =>
    http.post<T.OkDto>("/auth/reset-password", b, { noAuth: true }),
  changePassword: (currentPassword: string, newPassword: string) =>
    http.post<T.OkDto>("/auth/change-password", { currentPassword, newPassword }),
  sessions: () => http.get<T.SessionDto[]>("/auth/sessions"),
  revokeSession: (id: string) => http.del<T.OkDto>(`/auth/sessions/${e(id)}`),
  google: (idToken: string, mode?: "guest" | "host", deviceId?: string) =>
    http.post<T.AuthResultDto>("/auth/social/google", { idToken, mode, deviceId }, { noAuth: true }),
  linkGoogle: (idToken: string) => http.post<T.MeDto>("/auth/social/google/link", { idToken }),
  apple: (b: { identityToken: string; firstName?: string; lastName?: string; mode?: "guest" | "host"; deviceId?: string }) =>
    http.post<T.AuthResultDto>("/auth/social/apple", b, { noAuth: true }),
  linkApple: (identityToken: string) => http.post<T.MeDto>("/auth/social/apple/link", { identityToken }),
  terms: () => http.get<T.TermsStatusDto>("/auth/terms"),
  acceptTerms: (version: number) => http.post<T.TermsStatusDto>("/auth/terms/accept", { version }),
  declineTerms: () => http.post<T.OkDto>("/auth/terms/decline"),
  cancelDeletion: (b: { email?: string; phone?: string; password?: string; code?: string; deviceId?: string }) =>
    http.post<T.AuthResultDto>("/auth/account/deletion/cancel", b, { noAuth: true }),
  sendDeletionCancelCode: (b: { email?: string; phone?: string }) =>
    http.post<T.CodeSentDto>("/auth/account/deletion/cancel/send-code", b, { noAuth: true }),
};

// ---------------------------------------------------------------- Users (20)
export const users = {
  me: () => http.get<T.MeDto>("/users/me"),
  updateMe: (b: Partial<{
    firstName: string;
    lastName: string;
    displayName: string;
    bio: string;
    title: string;
    avatar: "";
    cover: string;
    location: T.LocationDto;
    socials: T.SocialLinksDto;
  }>) => http.patch<T.MeDto>("/users/me", b),
  deleteMe: (password?: string) => http.del<T.DeletionStatusDto>("/users/me", password ? { password } : {}),
  requestDeletion: (password?: string) => http.post<T.DeletionStatusDto>("/users/me/deletion", password ? { password } : {}),
  deletionStatus: () => http.get<T.DeletionStatusDto>("/users/me/deletion"),
  blocks: (q?: Page) => http.list<T.PublicUserDto>("/users/me/blocks", q),
  registerDevice: (b: { token: string; platform: "ios" | "android" | "web"; deviceId?: string; appVersion?: string }) =>
    http.post<T.OkDto>("/users/me/devices", b),
  removeDevice: (token: string) => http.del<T.OkDto>(`/users/me/devices/${e(token)}`),
  changeEmail: (email: string) => http.post<T.OkDto>("/users/me/email", { email }),
  confirmEmail: (email: string, code: string) => http.post<T.MeDto>("/users/me/email/confirm", { email, code }),
  setInterests: (interests: string[]) => http.put<T.MeDto>("/users/me/interests", { interests }),
  setMode: (mode: "guest" | "host") => http.patch<T.MeDto>("/users/me/mode", { mode }),
  changePhone: (phone: string) => http.post<T.OkDto>("/users/me/phone", { phone }),
  confirmPhone: (phone: string, code: string) => http.post<T.MeDto>("/users/me/phone/confirm", { phone, code }),
  updateSettings: (b: T.MeDto["settings"]) => http.patch<T.MeDto>("/users/me/settings", b),
  checkDisplayName: (name: string) =>
    http.get<{ name: string; available: boolean; suggestions: string[] }>("/users/display-name/check", { query: { name } }),
  search: (q: Page & { q?: string }) => http.list<T.PublicUserDto>("/users/search", q),
  get: (id: string) => http.get<T.PublicUserDto>(`/users/${e(id)}`),
  /** Events a user attends ("Joined Events"). */
  events: (id: string, q?: Page & { scope?: "upcoming" | "past" }) => http.list<T.UserEventCardDto>(`/users/${e(id)}/events`, q),
  block: (id: string) => http.post<T.OkDto>(`/users/${e(id)}/block`),
  unblock: (id: string) => http.del<T.OkDto>(`/users/${e(id)}/block`),
};

// ---------------------------------------------------------------- Content, taxonomy, meta, payments
export const content = {
  get: (kind: "terms" | "privacy" | "faq" | "walkthrough" | "event_terms_template") =>
    http.get<T.PublicContentDto>(`/content/${e(kind)}`, { noAuth: true }),
  version: (kind: string, version: number) =>
    http.get<T.PublicContentDto>(`/content/${e(kind)}/versions/${version}`, { noAuth: true }),
};
export type TaxonomyKind = "event_category" | "org_type" | "org_category" | "interest" | "report_reason";
export const taxonomy = {
  list: (kind: TaxonomyKind) => http.get<T.TaxonomyItemDto[]>(`/taxonomy/${kind}`, { noAuth: true }),
};
export const meta = { contract: () => http.get<T.ContractDto>("/meta/contract", { noAuth: true }) };
/** Socket.IO /realtime contract (event names and payload schemas). */
export const realtimeMeta = { contract: () => http.get<T.AnyRecord>("/meta/realtime", { noAuth: true }) };
export const payments = {
  config: () =>
    http.get<{ provider: string; enabled: boolean; publishableKey: string | null; paymentMethods: string[]; wallets: string[] }>(
      "/payments/config",
      { noAuth: true },
    ),
};

// ---------------------------------------------------------------- Discovery (8)
export const discovery = {
  /** BUG-02: Country dropdown; send `code` or `name` as location.country. */
  countries: () => http.get<T.CountryDto[]>("/discovery/countries", { noAuth: true }),
  categories: () => http.get<string[]>("/discovery/categories", { noAuth: true }),
  interests: () => http.get<string[]>("/discovery/interests", { noAuth: true }),
  featured: (q?: Page) => http.list<T.EventDto>("/discovery/featured", q, { noAuth: true }),
  feed: (q?: Cursor & { lat?: number; lng?: number; category?: string }) => http.list<T.EventDto>("/discovery/feed", q),
  following: (q?: Cursor) => http.list<T.EventDto>("/discovery/following", q),
  search: (q: Page & { type?: "events" | "organizations" | "users"; q?: string; lat?: number; lng?: number }) =>
    http.list<T.EventDto | T.OrganizationDto | T.PublicUserDto>("/discovery/search", q),
  tonight: (q?: Page & { lat?: number; lng?: number }) => http.list<T.EventDto>("/discovery/tonight", q, { noAuth: true }),
  searchEvents: (q: Page & { q?: string; lat?: number; lng?: number }) => http.list<T.EventDto>("/discovery/search/events", q),
  searchOrganizations: (q: Page & { q?: string }) => http.list<T.OrganizationDto>("/discovery/search/organizations", q),
  searchUsers: (q: Page & { q?: string }) => http.list<T.PublicUserDto>("/discovery/search/users", q),
  topOrganizers: () => http.get<T.OrganizationDto[]>("/discovery/top-organizers", { noAuth: true }),
};

// ---------------------------------------------------------------- Events (44)
export interface EventListQuery extends Page {
  q?: string;
  category?: string;
  city?: string;
  date?: string;
  from?: string;
  to?: string;
  priceMin?: number;
  priceMax?: number;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  /** Minimum distance in km (requires lat/lng). */
  radiusMinKm?: number;
  organizationId?: string;
  tonight?: boolean;
  free?: boolean;
  weekend?: boolean;
  featured?: boolean;
  sort?: "soon" | "popular" | "newest" | "price_asc" | "price_desc" | "featured";
}
export type HostTab = "live" | "drafts" | "in_review" | "past" | "cancelled" | "suspended" | "all";

export const events = {
  list: (q?: EventListQuery) => http.list<T.EventDto>("/events", q as Record<string, string | number | boolean | undefined>),
  categories: () => http.get<{ key: string; label?: string; count: number }[]>("/events/categories", { noAuth: true }),
  mine: (q?: Page & { tab?: HostTab; status?: T.EventStatusDto; q?: string }) => http.list<T.EventDto>("/events/mine", q),
  ofOrganization: (orgId: string, q?: Page & { tab?: HostTab; status?: T.EventStatusDto; q?: string }) =>
    http.list<T.EventDto>(`/organizations/${e(orgId)}/events`, q),
  get: (id: string, access?: EventAccess) => http.get<T.EventDto>(`/events/${e(id)}`, { headers: accessHeaders(access) }),
  create: (b: T.EventInput & { organizationId: string; title: string }) => http.post<T.EventDto>("/events", b),
  update: (id: string, b: T.EventInput) => http.patch<T.EventDto>(`/events/${e(id)}`, b),
  remove: (id: string) => http.del<T.OkDto>(`/events/${e(id)}`),
  publish: (id: string) => http.post<T.EventDto>(`/events/${e(id)}/publish`),
  unpublish: (id: string) => http.post<T.EventDto>(`/events/${e(id)}/unpublish`),
  cancel: (id: string, b: { reason?: string; confirm?: boolean }) => http.post<T.EventDto>(`/events/${e(id)}/cancel`, b),
  cancellationPreview: (id: string) => http.get<T.CancellationPreviewDto>(`/events/${e(id)}/cancellation-preview`),
  cancellationStatus: (id: string) => http.get<T.CancellationStatusDto>(`/events/${e(id)}/cancellation-status`),
  recordRepayment: (id: string, itemId: string, b: { method: "cash" | "card" | "bank_transfer" | "other"; reference?: string; proofKey?: string; note?: string }) =>
    http.post<T.CancellationItemDto>(`/events/${e(id)}/cancellation/items/${e(itemId)}/repayment`, b),
  retryCancellation: (id: string) => http.post<T.CancellationStatusDto>(`/events/${e(id)}/cancellation/retry`),
  unlock: (id: string, password: string) =>
    // public; noAuth so a wrong password (401 WRONG_EVENT_PASSWORD) doesn't trigger a token refresh
    http.post<{ accessToken: string; expiresAt: string }>(`/events/${e(id)}/unlock`, { password }, { noAuth: true }),
  view: (id: string, b: { source?: "direct" | "share" | "feed" | "search" | "tracking_link"; ref?: string; sessionId?: string } = {}) =>
    http.post<T.OkDto>(`/events/${e(id)}/view`, b),
  setTerms: (id: string, body: string) => http.put<T.EventTermsDto>(`/events/${e(id)}/terms`, { body }),
  setTheme: (id: string, b: { primary?: string; secondary?: string; accent?: string; onPrimary?: string }) =>
    http.patch<T.EventThemeDto>(`/events/${e(id)}/theme`, b),
  extractTheme: (id: string) => http.post<T.EventThemeDto>(`/events/${e(id)}/theme/extract`),
  aiContent: (id: string, prompt: string, apply?: boolean) =>
    http.post<{ caption?: string; tagline?: string; hashtags?: string[] }>(`/events/${e(id)}/ai/content`, { prompt, apply }),
  aiFlyer: (id: string, b: { prompt: string; size?: "1024x1024" | "1024x1536" | "1536x1024"; apply?: boolean }) =>
    http.post<{ url?: string; flyer?: string; [k: string]: unknown }>(`/events/${e(id)}/ai/flyer`, b),
  feePreview: (id: string) => http.get<T.FeePreviewDto>(`/events/${e(id)}/fee-preview`),
  analytics: (id: string, q?: { from?: string; to?: string; granularity?: "day" | "month" }) =>
    http.get<T.AnyRecord>(`/events/${e(id)}/analytics`, { query: q }),

  // ticket types
  addTicketType: (id: string, b: T.TicketTypeInput) => http.post<T.TicketTypeDto>(`/events/${e(id)}/ticket-types`, b),
  updateTicketType: (id: string, ttId: string, b: Partial<T.TicketTypeInput>) =>
    http.patch<T.TicketTypeDto>(`/events/${e(id)}/ticket-types/${e(ttId)}`, b),
  removeTicketType: (id: string, ttId: string) => http.del<T.OkDto>(`/events/${e(id)}/ticket-types/${e(ttId)}`),
  // ticket groups
  ticketGroups: (id: string) => http.get<T.TicketGroupDto[]>(`/events/${e(id)}/ticket-groups`),
  addTicketGroup: (id: string, b: T.TicketGroupInput) => http.post<T.TicketGroupDto>(`/events/${e(id)}/ticket-groups`, b),
  updateTicketGroup: (id: string, gid: string, b: Partial<T.TicketGroupInput>) =>
    http.patch<T.TicketGroupDto>(`/events/${e(id)}/ticket-groups/${e(gid)}`, b),
  removeTicketGroup: (id: string, gid: string) => http.del<T.OkDto>(`/events/${e(id)}/ticket-groups/${e(gid)}`),
  // ticket rules
  ticketRules: (id: string) => http.get<T.TicketRuleDto[]>(`/events/${e(id)}/ticket-rules`),
  addTicketRule: (id: string, b: T.TicketRuleInput) => http.post<T.TicketRuleDto>(`/events/${e(id)}/ticket-rules`, b),
  updateTicketRule: (id: string, rid: string, b: Partial<T.TicketRuleInput>) =>
    http.patch<T.TicketRuleDto>(`/events/${e(id)}/ticket-rules/${e(rid)}`, b),
  removeTicketRule: (id: string, rid: string) => http.del<T.OkDto>(`/events/${e(id)}/ticket-rules/${e(rid)}`),
  // custom fees
  customFees: (id: string) => http.get<T.CustomFeeDto[]>(`/events/${e(id)}/custom-fees`),
  addCustomFee: (id: string, b: T.CustomFeeInput) => http.post<T.CustomFeeDto>(`/events/${e(id)}/custom-fees`, b),
  updateCustomFee: (id: string, fid: string, b: Partial<T.CustomFeeInput>) =>
    http.patch<T.CustomFeeDto>(`/events/${e(id)}/custom-fees/${e(fid)}`, b),
  removeCustomFee: (id: string, fid: string) => http.del<T.OkDto>(`/events/${e(id)}/custom-fees/${e(fid)}`),
  // checkout questions
  questions: (id: string) => http.get<T.CheckoutQuestionDto[]>(`/events/${e(id)}/checkout-questions`),
  addQuestion: (id: string, b: T.CheckoutQuestionInput) => http.post<T.CheckoutQuestionDto>(`/events/${e(id)}/checkout-questions`, b),
  updateQuestion: (id: string, qid: string, b: Partial<T.CheckoutQuestionInput>) =>
    http.patch<T.CheckoutQuestionDto>(`/events/${e(id)}/checkout-questions/${e(qid)}`, b),
  removeQuestion: (id: string, qid: string) => http.del<T.OkDto>(`/events/${e(id)}/checkout-questions/${e(qid)}`),
  // ticket validity
  validity: (id: string) => http.get<T.TicketValidityConfigDto>(`/events/${e(id)}/ticket-validity`),
  setValidity: (id: string, b: T.TicketValidityInput) => http.put<T.TicketValidityConfigDto>(`/events/${e(id)}/ticket-validity`, b),
  // invites
  invites: (id: string, q?: Page) => http.list<T.InviteDto>(`/events/${e(id)}/invites`, q),
  invite: (id: string, invites: { userId?: string; email?: string; phone?: string }[]) =>
    http.post<T.AnyRecord>(`/events/${e(id)}/invites`, { invites }),
  revokeInvite: (id: string, inviteId: string) => http.del<T.OkDto>(`/events/${e(id)}/invites/${e(inviteId)}`),
  /** RespondInviteDto is `{ accept }` only (forbidNonWhitelisted: extra keys 400). */
  respondInvite: (id: string, accept: boolean) =>
    http.post<{ ok: boolean; eventId: string; status: "accepted" | "declined" }>(`/events/${e(id)}/invites/respond`, { accept }),
  acceptInviteToken: (token: string) =>
    http.post<{ ok: boolean; eventId: string; status: "accepted" | "declined" }>(`/events/invites/accept/${e(token)}`),
};

// ---------------------------------------------------------------- Orders & checkout (17)
export const orders = {
  quote: (b: { eventId: string; lines: T.OrderLineInput[]; promoCode?: string; trackingRef?: string; accessCode?: string }, access?: EventAccess) =>
    http.post<T.QuoteResultDto>("/orders/quote", b, { headers: accessHeaders(access) }),
  /** Pass the same `idempotencyKey` when retrying the same Pay tap after a network error. */
  create: (b: T.CreateOrderInput, opts?: { idempotencyKey?: string; access?: EventAccess }) =>
    http.post<T.CreateOrderResultDto>("/orders", b, { headers: { ...accessHeaders(opts?.access), ...idem(opts?.idempotencyKey) } }),
  rsvp: (b: T.RsvpInput, access?: EventAccess) =>
    http.post<T.CreateOrderResultDto>("/orders/rsvp", b, { headers: accessHeaders(access) }),
  mine: (q?: Page & { scope?: "upcoming" | "past" | "all" }) => http.list<T.OrderDto>("/orders/me", q),
  get: (id: string) => http.get<T.OrderDto>(`/orders/${e(id)}`),
  cancel: (id: string) => http.post<T.OkDto>(`/orders/${e(id)}/cancel`),
  requestRefund: (id: string, reason: T.RefundReason, note?: string) =>
    http.post<T.OrderDto>(`/orders/${e(id)}/refund-request`, { reason, note }),
  answerFile: (id: string, questionId: string) => http.get<T.SignedFileDto>(`/orders/${e(id)}/answers/${e(questionId)}/file`),

  // host side
  complimentary: (eventId: string, b: { userId?: string; email?: string; phone?: string; ticketTypeId: string; qty: number; message?: string }) =>
    http.post<T.OrderDto>(`/events/${e(eventId)}/complimentary`, b),
  ofOrganization: (orgId: string, q?: Page & { eventId?: string; status?: T.OrderStatusDto; source?: T.OrderDto["source"]; q?: string }) =>
    http.list<T.OrderDto>(`/organizations/${e(orgId)}/orders`, q),
  refundRequests: (orgId: string, q?: Page & { eventId?: string; tab?: "pending" | "resolved" | "all" }) =>
    http.list<T.OrderDto>(`/organizations/${e(orgId)}/refund-requests`, q),
  hostGet: (id: string) => http.get<T.OrderDto>(`/host/orders/${e(id)}`),
  hostAnswerFile: (id: string, questionId: string) =>
    http.get<T.SignedFileDto>(`/host/orders/${e(id)}/answers/${e(questionId)}/file`),
  approveRefund: (id: string, b: { note?: string; ticketIds?: string[]; amount?: number } = {}) =>
    http.post<T.OrderDto>(`/host/orders/${e(id)}/refund/approve`, b),
  declineRefund: (id: string, note?: string) => http.post<T.OrderDto>(`/host/orders/${e(id)}/refund/decline`, { note }),
  refunds: (id: string) => http.get<T.RefundableDto>(`/host/orders/${e(id)}/refunds`),
};

// ---------------------------------------------------------------- Tickets (8) + scanning (6)
export const tickets = {
  mine: (q?: Page & { scope?: "upcoming" | "past" | "all" }) => http.list<T.TicketDto>("/tickets/me", q),
  get: (id: string) => http.get<T.TicketDto>(`/tickets/${e(id)}`),
  transfer: (id: string, b: { userId?: string; email?: string; phone?: string }) => http.post<T.AnyRecord>(`/tickets/${e(id)}/transfer`, b),
  attendees: (eventId: string, q?: Page) =>
    http.get<{ count?: number; total?: number; attendees?: T.PublicUserDto[]; data?: T.PublicUserDto[]; visible?: boolean }>(
      `/events/${e(eventId)}/attendees`,
      { query: q },
    ),
  ofEvent: (eventId: string, q?: Page & { tab?: "all" | "scanned" | "not_scanned" | "guest_list"; status?: T.TicketDto["status"]; q?: string }) =>
    http.list<T.TicketDto>(`/events/${e(eventId)}/tickets`, q),
  scan: (eventId: string, code: string) => http.post<T.ScanResultDto>(`/events/${e(eventId)}/scan`, { code }),
  scanStats: (eventId: string) =>
    http.get<{ total?: number; scanned?: number; remaining?: number; [k: string]: unknown }>(`/events/${e(eventId)}/scan/stats`),
  undoScan: (eventId: string, ticketId: string) => http.post<T.TicketDto>(`/events/${e(eventId)}/scan/undo/${e(ticketId)}`),
  devices: (eventId: string) => http.get<T.ScannerDeviceDto[]>(`/events/${e(eventId)}/scan/devices`),
  registerDevice: (eventId: string, deviceId: string, name?: string) =>
    http.post<T.RegisteredDeviceDto>(`/events/${e(eventId)}/scan/devices`, { deviceId, name }),
  revokeDevice: (eventId: string, deviceId: string) => http.del<T.OkDto>(`/events/${e(eventId)}/scan/devices/${e(deviceId)}`),
  roster: (eventId: string, deviceId: string) =>
    http.get<T.EncryptedRosterDto>(`/events/${e(eventId)}/scan/roster`, { headers: { "X-Device-Id": deviceId } }),
  sync: (eventId: string, deviceId: string, scans: T.OfflineScanInput[]) =>
    http.post<T.OfflineSyncResultDto>(`/events/${e(eventId)}/scan/sync`, { deviceId, scans }),
  conflicts: (eventId: string, q?: Page) => http.list<T.ScanConflictDto>(`/events/${e(eventId)}/scan/conflicts`, q),
};

// ---------------------------------------------------------------- Waitlist (6)
export const waitlist = {
  ofEvent: (eventId: string, q?: Page) => http.list<T.WaitlistEntryDto>(`/events/${e(eventId)}/waitlist`, q),
  join: (eventId: string, b: { ticketTypeId?: string; qty?: number } = {}) =>
    http.post<T.WaitlistEntryDto>(`/events/${e(eventId)}/waitlist`, b),
  leave: (eventId: string) => http.del<T.OkDto>(`/events/${e(eventId)}/waitlist`),
  decline: (eventId: string) => http.post<T.OkDto>(`/events/${e(eventId)}/waitlist/decline`),
  me: (eventId: string) => http.get<T.WaitlistEntryDto>(`/events/${e(eventId)}/waitlist/me`),
  offer: (eventId: string, entryId: string) => http.post<T.WaitlistEntryDto>(`/events/${e(eventId)}/waitlist/${e(entryId)}/offer`),
};

// ---------------------------------------------------------------- Reviews (6)
export const reviews = {
  ofEvent: (eventId: string, q?: Page) => http.list<T.ReviewDto>(`/events/${e(eventId)}/reviews`, q),
  mine: (eventId: string) => http.get<T.MyReviewStateDto>(`/events/${e(eventId)}/reviews/me`),
  upsert: (eventId: string, rating: number, text?: string) =>
    http.put<T.ReviewDto>(`/events/${e(eventId)}/reviews/me`, { rating, text }),
  eventSummary: (eventId: string) => http.get<T.RatingSummaryDto>(`/events/${e(eventId)}/reviews/summary`),
  ofOrganization: (orgId: string, q?: Page) => http.list<T.ReviewDto>(`/organizations/${e(orgId)}/reviews`, q),
  orgSummary: (orgId: string) => http.get<T.RatingSummaryDto>(`/organizations/${e(orgId)}/reviews/summary`),
};

// ---------------------------------------------------------------- Organizations (12) + team (8) + verification (3)
export const organizations = {
  list: (q?: Page & { q?: string; type?: string; category?: string }) => http.list<T.OrganizationDto>("/organizations", q),
  create: (b: T.OrganizationInput) => http.post<T.OrganizationDto>("/organizations", b),
  mine: () => http.get<T.OrganizationDto[]>("/organizations/me"),
  top: (limit?: number) => http.get<T.OrganizationDto[]>("/organizations/top", { query: { limit } }),
  get: (orgId: string) => http.get<T.OrganizationDto>(`/organizations/${e(orgId)}`),
  update: (orgId: string, b: Partial<T.OrganizationInput>) => http.patch<T.OrganizationDto>(`/organizations/${e(orgId)}`, b),
  remove: (orgId: string) => http.del<T.OkDto>(`/organizations/${e(orgId)}`),
  dashboard: (orgId: string) => http.get<T.AnyRecord>(`/organizations/${e(orgId)}/dashboard`),
  analytics: (orgId: string, q?: { from?: string; to?: string; granularity?: "day" | "month"; eventId?: string }) =>
    http.get<T.AnyRecord>(`/organizations/${e(orgId)}/analytics`, { query: q }),
  analyticsCsv: (orgId: string, q?: { from?: string; to?: string; granularity?: "day" | "month"; eventId?: string }) =>
    http.get<string>(`/organizations/${e(orgId)}/analytics/export.csv`, { query: q, text: true }),
  // Stripe Express payout account
  stripeStatus: (orgId: string, refresh = false) =>
    http.get<T.StripeStatusDto>(`/organizations/${e(orgId)}/stripe/status`, { query: { refresh: refresh || undefined } }),
  stripeOnboardingLink: (orgId: string) => http.post<{ url: string; expiresAt: string }>(`/organizations/${e(orgId)}/stripe/onboarding-link`),
  stripeDashboardLink: (orgId: string) => http.post<{ url: string }>(`/organizations/${e(orgId)}/stripe/dashboard-link`),
  stripeBalance: (orgId: string) => http.get<T.StripeBalanceDto>(`/organizations/${e(orgId)}/stripe/balance`),
  stripePayouts: (orgId: string, q?: { limit?: number; startingAfter?: string }) =>
    http.get<T.StripePayoutListDto>(`/organizations/${e(orgId)}/stripe/payouts`, { query: q }),

  members: (orgId: string) => http.get<T.MemberDto[]>(`/organizations/${e(orgId)}/members`),
  inviteMember: (orgId: string, b: {
    name: string;
    email: string;
    phone?: string;
    avatar?: string;
    role: "event_manager" | "door_manager";
    eventIds?: string[];
    isPointOfContact?: boolean;
    canSellAtDoor?: boolean;
  }) => http.post<T.TeamInviteDto>(`/organizations/${e(orgId)}/members`, b),
  updateMember: (orgId: string, memberId: string, b: Partial<{
    name: string;
    email: string;
    phone: string;
    avatar: string;
    role: "event_manager" | "door_manager";
    eventIds: string[];
    isPointOfContact: boolean;
    canSellAtDoor: boolean;
  }>) => http.patch<T.MemberDto>(`/organizations/${e(orgId)}/members/${e(memberId)}`, b),
  removeMember: (orgId: string, memberId: string) => http.del<T.OkDto>(`/organizations/${e(orgId)}/members/${e(memberId)}`),
  revokeInvite: (orgId: string, inviteId: string) => http.del<T.OkDto>(`/organizations/${e(orgId)}/team-invites/${e(inviteId)}`),
  resendInvite: (orgId: string, inviteId: string) =>
    http.post<T.TeamInviteDto>(`/organizations/${e(orgId)}/team-invites/${e(inviteId)}/resend`),

  verification: (orgId: string) => http.get<T.OrgVerificationStateDto>(`/organizations/${e(orgId)}/verification`),
  saveVerification: (orgId: string, b: { businessName?: string; website?: string; ownerIdDocumentKey?: string; businessRegistrationKey?: string }) =>
    http.put<T.OrgVerificationStateDto>(`/organizations/${e(orgId)}/verification`, b),
  submitVerification: (orgId: string) => http.post<T.OrgVerificationStateDto>(`/organizations/${e(orgId)}/verification/submit`),
};

export const teamInvites = {
  preview: (token: string) => http.post<T.TeamInvitePreviewDto>("/team-invites/preview", { token }, { noAuth: true }),
  accept: (token: string) =>
    http.post<{ organizationId: string; memberId: string; role: T.OrgRole }>("/team-invites/accept", { token }),
  /** Pending invitations sent to my verified email (in-app list). */
  mine: () => http.get<T.MyTeamInviteDto[]>("/users/me/team-invites"),
  acceptById: (inviteId: string) =>
    http.post<{ organizationId: string; memberId: string; role: T.OrgRole }>(`/team-invites/${e(inviteId)}/accept`),
  declineById: (inviteId: string) => http.post<T.AnyRecord>(`/team-invites/${e(inviteId)}/decline`),
};

// ---------------------------------------------------------------- Social (35)
export const social = {
  favorite: (eventId: string) => http.post<T.ToggleResultDto>(`/events/${e(eventId)}/favorite`),
  unfavorite: (eventId: string) => http.del<T.ToggleResultDto>(`/events/${e(eventId)}/favorite`),
  favorites: (q?: Page) => http.list<T.EventDto>("/users/me/favorites", q),

  followOrg: (id: string) => http.post<T.FollowStateDto>(`/organizations/${e(id)}/follow`),
  unfollowOrg: (id: string) => http.del<T.FollowStateDto>(`/organizations/${e(id)}/follow`),
  orgFollowers: (id: string, q?: Page) => http.list<T.FollowRequestDto>(`/organizations/${e(id)}/followers`, q),
  followedOrgs: (q?: Page) => http.list<T.OrganizationDto>("/follows/organizations", q),

  followUser: (id: string) => http.post<T.FollowStateDto>(`/users/${e(id)}/follow`),
  unfollowUser: (id: string) => http.del<T.FollowStateDto>(`/users/${e(id)}/follow`),
  followers: (userId: string, q?: Page) => http.list<T.FollowRequestDto>(`/users/${e(userId)}/followers`, q),
  following: (userId: string, q?: Page) => http.list<T.FollowRequestDto>(`/users/${e(userId)}/following`, q),
  relationship: (userId: string) => http.get<T.AnyRecord>(`/users/${e(userId)}/relationship`),
  removeFollower: (userId: string) => http.del<T.OkDto>(`/follows/followers/${e(userId)}`),
  requests: (q?: Page) => http.list<T.FollowRequestDto>("/follows/requests", q),
  acceptRequest: (id: string) => http.post<T.OkDto>(`/follows/requests/${e(id)}/accept`),
  declineRequest: (id: string) => http.post<T.OkDto>(`/follows/requests/${e(id)}/decline`),

  feed: (q?: Cursor & { tab?: "foryou" | "following"; hashtag?: string; eventId?: string }) => http.list<T.PostDto>("/posts/feed", q),
  saved: (q?: Page) => http.list<T.PostDto>("/posts/saved", q),
  userPosts: (userId: string, q?: Page) => http.list<T.PostDto>(`/users/${e(userId)}/posts`, q),
  orgPosts: (orgId: string, q?: Page) => http.list<T.PostDto>(`/organizations/${e(orgId)}/posts`, q),
  createPost: (b: T.CreatePostInput) => http.post<T.PostDto>("/posts", b),
  /** BUG-03: events I can make a verified event post about; empty = disable "Create verified event post". */
  verifiedEvents: () => http.get<T.VerifiedPostEventDto[]>("/posts/verified-events"),
  post: (id: string) => http.get<T.PostDto>(`/posts/${e(id)}`),
  updatePost: (id: string, b: { caption?: string; location?: string; visibility?: "public" | "followers"; hashtags?: string[] }) =>
    http.patch<T.PostDto>(`/posts/${e(id)}`, b),
  deletePost: (id: string) => http.del<T.OkDto>(`/posts/${e(id)}`),
  like: (id: string) => http.post<T.ToggleResultDto>(`/posts/${e(id)}/like`),
  unlike: (id: string) => http.del<T.ToggleResultDto>(`/posts/${e(id)}/like`),
  save: (id: string) => http.post<T.ToggleResultDto>(`/posts/${e(id)}/save`),
  unsave: (id: string) => http.del<T.ToggleResultDto>(`/posts/${e(id)}/save`),
  share: (id: string) => http.post<T.AnyRecord>(`/posts/${e(id)}/share`),

  comments: (postId: string, q?: Page & { sort?: "best" | "newest"; parentId?: string }) =>
    http.list<T.CommentDto>(`/posts/${e(postId)}/comments`, q),
  comment: (postId: string, text: string, parentId?: string) => http.post<T.CommentDto>(`/posts/${e(postId)}/comments`, { text, parentId }),
  deleteComment: (id: string) => http.del<T.OkDto>(`/comments/${e(id)}`),
  likeComment: (id: string) => http.post<T.ToggleResultDto>(`/comments/${e(id)}/like`),
  unlikeComment: (id: string) => http.del<T.ToggleResultDto>(`/comments/${e(id)}/like`),

  report: (b: { targetType: "post" | "user" | "comment" | "event"; targetId: string; reason: string; comment?: string }) =>
    http.post<T.ReportReceiptDto>("/reports", b),
  myReports: (q?: Page) => http.list<T.ReportReceiptDto>("/reports/mine", q),
};

// ---------------------------------------------------------------- Messaging (7)
export const messaging = {
  conversations: (q?: Cursor) => http.list<T.ConversationDto>("/conversations", q),
  start: (participantId: string) => http.post<T.ConversationDto>("/conversations", { participantId }),
  messages: (id: string, q?: Cursor) => http.list<T.MessageDto>(`/conversations/${e(id)}/messages`, q),
  send: (id: string, b: { text?: string; attachments?: T.AttachmentDto[]; clientId?: string }) =>
    http.post<T.MessageDto>(`/conversations/${e(id)}/messages`, b),
  read: (id: string) => http.post<T.OkDto>(`/conversations/${e(id)}/read`),
  deleteMessage: (messageId: string) => http.del<T.OkDto>(`/conversations/messages/${e(messageId)}`),
  unreadCount: () => http.get<{ count?: number; unread?: number }>("/conversations/unread-count"),
};

// ---------------------------------------------------------------- Notifications (6)
export const notifications = {
  list: (q?: Cursor) => http.list<T.NotificationDto>("/notifications", q),
  unreadCount: () => http.get<{ count?: number; unread?: number; unreadCount?: number }>("/notifications/unread-count"),
  read: (id: string) => http.post<T.OkDto>(`/notifications/${e(id)}/read`),
  readAll: () => http.post<T.OkDto>("/notifications/read-all"),
  preferences: () => http.get<{ pushEnabled?: boolean; notificationPrefs?: Record<string, boolean> }>("/notifications/preferences"),
  /** Every notification type with its audience and data keys (for the preferences screen). */
  types: () => http.get<{ type: string; audience?: string; label?: string; description?: string; dataKeys?: string[]; [k: string]: unknown }[]>("/notifications/types"),
  updatePreferences: (b: T.MeDto["settings"]) => http.patch<T.AnyRecord>("/notifications/preferences", b),
};

// ---------------------------------------------------------------- Media (5)
export const media = {
  presign: (b: { purpose: T.MediaPurpose; contentType: string; size: number; fileName?: string }) =>
    http.post<T.PresignResultDto>("/media/presign", b),
  confirm: (key: string) => http.post<T.MediaAssetDto>("/media/confirm", { key }),
  confirmAvatar: (key: string, posterKey?: string) => http.post<T.AvatarResultDto>("/media/avatar/confirm", { key, posterKey }),
  confirmCheckoutUpload: (key: string) => http.post<T.CheckoutUploadResultDto>("/media/checkout-uploads/confirm", { key }),
  remove: (key: string) => http.del<T.OkDto>("/media", { key }),
};

// ---------------------------------------------------------------- Host tools: promo codes (7)
export const promoCodes = {
  list: (orgId: string, q?: Page & { eventId?: string; status?: "active" | "paused"; q?: string }) =>
    http.list<T.PromoCodeDto>(`/organizations/${e(orgId)}/promo-codes`, q),
  create: (orgId: string, b: T.PromoCodeInput) => http.post<T.PromoCodeDto>(`/organizations/${e(orgId)}/promo-codes`, b),
  get: (id: string) => http.get<T.PromoCodeDto>(`/promo-codes/${e(id)}`),
  update: (id: string, b: Partial<Omit<T.PromoCodeInput, "eventId">>) => http.patch<T.PromoCodeDto>(`/promo-codes/${e(id)}`, b),
  remove: (id: string) => http.del<T.OkDto>(`/promo-codes/${e(id)}`),
  pause: (id: string) => http.post<T.PromoCodeDto>(`/promo-codes/${e(id)}/pause`),
  resume: (id: string) => http.post<T.PromoCodeDto>(`/promo-codes/${e(id)}/resume`),
};

// ---------------------------------------------------------------- Tracking links (7 browser-callable)
export const trackingLinks = {
  list: (orgId: string, q?: Page & { eventId?: string; q?: string; sort?: "recent" | "clicks" | "revenue" | "sales" | "activity"; channel?: T.TrackingChannel; from?: string; to?: string }) =>
    http.list<T.TrackingLinkDto>(`/organizations/${e(orgId)}/tracking-links`, q),
  create: (orgId: string, b: { eventId: string; campaign: string; label?: string; destination?: T.TrackingLinkDto["destination"]; ref?: string; channel?: T.TrackingChannel }) =>
    http.post<T.TrackingLinkDto>(`/organizations/${e(orgId)}/tracking-links`, b),
  performance: (id: string, period: "7d" | "30d" | "90d" | "all" = "30d") =>
    http.get<T.TrackingPerformanceDto>(`/tracking-links/${e(id)}`, { query: { period } }),
  remove: (id: string) => http.del<T.OkDto>(`/tracking-links/${e(id)}`),
  activate: (id: string) => http.post<T.TrackingLinkDto>(`/tracking-links/${e(id)}/activate`),
  /** Rename / re-label / re-channel; ref and URL stay the same. */
  update: (id: string, b: { campaign?: string; label?: string; channel?: T.TrackingChannel }) =>
    http.patch<T.TrackingLinkDto>(`/tracking-links/${e(id)}`, b),
  deactivate: (id: string) => http.post<T.TrackingLinkDto>(`/tracking-links/${e(id)}/deactivate`),
  /** Web landing /e/:slug?ref= records the click and returns the ref to keep for checkout. */
  recordClick: (eventSlug: string, ref?: string) =>
    http.post<T.RecordClickResultDto>("/tracking/clicks", { eventSlug, ref }, { noAuth: true }),
};

// ---------------------------------------------------------------- SMS (8)
export const sms = {
  list: (orgId: string, q?: Page & { view?: "pending" | "active" | "completed" | "rejected"; status?: T.SmsBlastDto["status"] }) =>
    http.list<T.SmsBlastDto>(`/organizations/${e(orgId)}/sms-blasts`, q),
  create: (orgId: string, b: T.SmsBlastInput) => http.post<T.SmsBlastDto>(`/organizations/${e(orgId)}/sms-blasts`, b),
  preview: (orgId: string, b: Partial<T.SmsBlastInput>) => http.post<T.SmsPreviewDto>(`/organizations/${e(orgId)}/sms-blasts/preview`, b),
  usage: (orgId: string) => http.get<T.SmsUsageDto>(`/organizations/${e(orgId)}/sms-usage`),
  get: (id: string) => http.get<T.SmsBlastDto>(`/sms-blasts/${e(id)}`),
  update: (id: string, b: Partial<T.SmsBlastInput>) => http.patch<T.SmsBlastDto>(`/sms-blasts/${e(id)}`, b),
  cancel: (id: string) => http.post<T.SmsBlastDto>(`/sms-blasts/${e(id)}/cancel`),
  send: (id: string) => http.post<T.SmsBlastDto>(`/sms-blasts/${e(id)}/send`),
};

// ---------------------------------------------------------------- Boosts (6)
export const boosts = {
  packages: () => http.get<T.BoostPackagesDto>("/boosts/packages"),
  quote: (durationDays: number) => http.get<T.BoostQuoteDto>("/boosts/quote", { query: { durationDays } }),
  get: (id: string) => http.get<T.BoostDto>(`/boosts/${e(id)}`),
  cancel: (id: string) => http.post<T.BoostDto>(`/boosts/${e(id)}/cancel`),
  list: (orgId: string, q?: Page & { status?: T.BoostDto["status"]; eventId?: string }) =>
    http.list<T.BoostDto>(`/organizations/${e(orgId)}/boosts`, q),
  summary: (orgId: string) => http.get<T.BoostSummaryDto>(`/organizations/${e(orgId)}/boosts/summary`),
  create: (orgId: string, b: { eventId: string; durationDays: number; funding: "wallet" | "card"; startMode?: "immediately" | "scheduled"; startAt?: string }, key?: string) =>
    http.post<T.BoostDto>(`/organizations/${e(orgId)}/boosts`, b, { headers: idem(key) }),
};

// ---------------------------------------------------------------- Door sales (3)
export const doorSales = {
  quote: (eventId: string, lines: T.OrderLineInput[]) => http.post<T.DoorQuoteResultDto>(`/events/${e(eventId)}/door-sales/quote`, { lines }),
  sell: (eventId: string, b: {
    lines: T.OrderLineInput[];
    tender: "cash" | "card";
    amountCollected: number;
    receiptReference?: string;
    buyer?: { name?: string; email?: string; phone?: string };
    deviceId?: string;
  }, key?: string) => http.post<T.DoorSaleResultDto>(`/events/${e(eventId)}/door-sales`, b, { headers: idem(key) }),
  summary: (eventId: string) => http.get<T.SalesSummaryDto>(`/events/${e(eventId)}/sales-summary`),
  /** Past door sales of the event, newest first. */
  list: (eventId: string, q?: Page & { tender?: "cash" | "card"; operatorId?: string; q?: string }) =>
    http.list<T.DoorSaleOrderDto>(`/events/${e(eventId)}/door-sales`, q),
};

// ---------------------------------------------------------------- Wallet (2 + cancellation in events), withdrawals (4), deposits (3)
export const wallet = {
  get: (orgId: string) => http.get<T.WalletDto>(`/organizations/${e(orgId)}/wallet`),
  transactions: (orgId: string, q?: Page & { types?: string[] }) =>
    http.list<T.WalletTransactionDto>(`/organizations/${e(orgId)}/wallet/transactions`, q),
};
export const withdrawals = {
  list: (orgId: string, q?: Page & { status?: T.WithdrawalDto["status"] }) => http.list<T.WithdrawalDto>(`/organizations/${e(orgId)}/withdrawals`, q),
  create: (orgId: string, amount: number, key?: string) =>
    http.post<T.WithdrawalDto>(`/organizations/${e(orgId)}/withdrawals`, { amount }, { headers: idem(key) }),
  get: (id: string) => http.get<T.WithdrawalDto>(`/withdrawals/${e(id)}`),
  cancel: (id: string) => http.post<T.WithdrawalDto>(`/withdrawals/${e(id)}/cancel`),
};
export const deposits = {
  list: (orgId: string, q?: Page & { status?: T.DepositDto["status"] }) => http.list<T.DepositDto>(`/organizations/${e(orgId)}/deposits`, q),
  create: (orgId: string, amount: number, key?: string) =>
    http.post<T.CreateDepositResultDto>(`/organizations/${e(orgId)}/deposits`, { amount }, { headers: idem(key) }),
  get: (id: string) => http.get<T.DepositDto>(`/deposits/${e(id)}`),
};

export type { Pagination };

/** Upload a file the way the API wants: presign → PUT bytes → confirm. Returns the public URL and key. */
export async function uploadFile(
  file: File,
  purpose: T.MediaPurpose,
): Promise<{ key: string; url: string; name: string; type: string }> {
  const pre = await media.presign({ purpose, contentType: file.type || "application/octet-stream", size: file.size, fileName: file.name });
  const put = await fetch(pre.uploadUrl, { method: "PUT", headers: pre.headers, body: file });
  if (!put.ok) throw new Error(`Upload of ${file.name} failed (${put.status})`);
  if (purpose === "avatar") {
    const r = await media.confirmAvatar(pre.key);
    return { key: pre.key, url: r.avatar, name: file.name, type: file.type };
  }
  if (purpose === "checkout_upload") {
    await media.confirmCheckoutUpload(pre.key);
    return { key: pre.key, url: "", name: file.name, type: file.type };
  }
  if (purpose === "verification_document") return { key: pre.key, url: "", name: file.name, type: file.type };
  const asset = await media.confirm(pre.key);
  return { key: pre.key, url: asset.publicUrl || pre.publicUrl, name: file.name, type: file.type };
}
