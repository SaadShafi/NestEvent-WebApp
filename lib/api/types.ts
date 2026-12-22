/* Nest API DTOs (from docs/API-WEB.md §5 Schemas). Money is integer cents, dates ISO-8601 UTC. */

export type ID = string;
export type ISO = string;

export interface OkDto { ok: boolean }
export interface CodeSentDto {
  ok: boolean;
  channel?: "email" | "sms";
  codeLength?: number;
  expiresInSeconds?: number;
  cooldownSeconds?: number;
  devCode?: string;
}

export interface TokensDto {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
  refreshExpiresAt: ISO;
  tokenType: string;
}

export interface UserStatsDto { posts: number; followers: number; following: number }
/** GET /discovery/countries (BUG-02). */
export interface CountryDto {
  code: string;
  name: string;
}
export interface LocationDto {
  address?: string;
  city?: string;
  country?: string;
  zipcode?: string;
  lat?: number;
  lng?: number;
}
/** Per link: a URL sets it, null removes it, a missing key leaves it unchanged (BUG-01). Never send "". */
export interface SocialLinksDto {
  instagram?: string | null;
  x?: string | null;
  youtube?: string | null;
  snapchat?: string | null;
  tiktok?: string | null;
  website?: string | null;
}

export interface PublicUserDto {
  id: ID;
  firstName: string;
  lastName: string;
  displayName?: string;
  avatar?: string;
  avatarType?: "image" | "video";
  avatarPoster?: string;
  cover?: string;
  bio?: string;
  title?: string;
  interests?: string[];
  location?: LocationDto;
  socials?: SocialLinksDto;
  verified: boolean;
  stats: UserStatsDto;
  privateAccount: boolean;
  relationship?: { following?: boolean; followedBy?: boolean; requested?: boolean; blocked?: boolean; state?: string };
  createdAt: ISO;
}

export interface MeDto extends PublicUserDto {
  status: "active" | "suspended" | "pending_deletion";
  termsAcceptedVersion?: number;
  currentTermsVersion?: number | null;
  termsAcceptanceRequired?: boolean;
  deletion?: { requestedAt?: ISO; scheduledFor?: ISO };
  email?: string;
  phone?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  preferredMode: "guest" | "host";
  settings: {
    pushEnabled?: boolean;
    notificationPrefs?: Record<string, boolean>;
    attendeeVisibility?: "public" | "hidden";
    defaultPostVisibility?: "public" | "followers";
    privateAccount?: boolean;
    marketingConsent?: boolean;
  };
  linkedProviders: ("google" | "apple")[];
  hasPassword: boolean;
}

export interface AuthResultDto {
  user: MeDto;
  tokens: TokensDto;
  isNew?: boolean;
  termsAcceptanceRequired: boolean;
  emailVerificationRequired: boolean;
  phoneVerificationRequired: boolean;
  currentTermsVersion?: number | null;
  verificationSent?: boolean;
}

export interface PhoneOtpResultDto {
  ok: boolean;
  user?: MeDto;
  tokens?: TokensDto;
  actionToken?: string;
  isNew?: boolean;
  termsAcceptanceRequired?: boolean;
  currentTermsVersion?: number | null;
}

export interface TermsStatusDto {
  currentVersion?: number | null;
  acceptedVersion?: number | null;
  acceptanceRequired: boolean;
  acceptedAt?: ISO;
}

export interface SessionDto {
  id: ID;
  createdAt: ISO;
  lastUsedAt?: ISO;
  userAgent?: string;
  ip?: string;
  deviceId?: string;
  /** X-Device-Name sent at sign-in, else derived from the user agent ("Chrome on Mac"). */
  deviceName?: string;
  expiresAt: ISO;
  current: boolean;
  scope?: "user" | "admin";
}

export interface DeletionStatusDto {
  status: "active" | "pending_deletion";
  requestedAt?: ISO;
  scheduledFor?: ISO;
  blockers: string[];
  graceDays: number;
}

export interface TaxonomyItemDto { key: string; label: string; sortOrder: number }

export interface PublicContentDto {
  kind: "terms" | "privacy" | "faq" | "walkthrough" | "event_terms_template";
  version: number;
  title: string;
  body?: string;
  items?: { question?: string; answer?: string; title?: string; body?: string; image?: string }[];
  publishedAt?: ISO;
}

export interface ContractDto {
  apiVersion: string;
  otpLength: { user: number; admin: number };
  passwordPolicy: { minLength: number; maxLength: number; description: string };
  currency: string;
  enums: Record<string, string[]>;
  labels?: { deletionBlockers?: Record<string, string>; walletTransactionTypes?: Record<string, string> };
}

// ---------------------------------------------------------------- organizations

export type OrgRole = "owner" | "event_manager" | "door_manager";

export interface OrganizationDto {
  id: ID;
  name: string;
  slug: string;
  type: string;
  categories: string[];
  genres: string[];
  description?: string;
  logo?: string;
  cover?: string;
  email?: string;
  phone?: string;
  socials?: SocialLinksDto;
  location?: LocationDto;
  sellingRegions: string[];
  ownerId: ID;
  status: "active" | "suspended";
  verified: boolean;
  inReview: boolean;
  verificationStatus: string;
  stats: { followers?: number; events?: number; [k: string]: number | undefined };
  rating: { avg?: number | null; count?: number } | null;
  stripe?: { connected?: boolean; chargesEnabled?: boolean; payoutsEnabled?: boolean };
  myRole?: OrgRole;
  following?: boolean;
  createdAt: ISO;
}

export interface OrganizationInput {
  name: string;
  type: string;
  categories?: string[];
  genres?: string[];
  description?: string;
  logo?: string;
  cover?: string;
  email?: string;
  phone?: string;
  pointOfContact?: { name?: string; email?: string; phone?: string };
  socials?: SocialLinksDto;
  location?: LocationDto;
  sellingRegions?: string[];
}

export interface MemberDto {
  id: ID;
  organizationId: ID;
  userId?: ID;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  role: OrgRole;
  eventIds: ID[];
  status: string;
  isPointOfContact: boolean;
  canSellAtDoor: boolean;
  kind: "member" | "invite";
  inviteExpiresAt?: ISO;
  createdAt: ISO;
}

export interface TeamInviteDto {
  id: ID;
  organizationId: ID;
  email: string;
  name: string;
  phone?: string;
  role: "event_manager" | "door_manager";
  eventIds: ID[];
  canSellAtDoor: boolean;
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: ISO;
  createdAt: ISO;
}

export interface TeamInvitePreviewDto {
  organizationId: ID;
  organizationName: string;
  organizationLogo?: string;
  role: OrgRole;
  emailHint: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: ISO;
}

export interface OrgVerificationStateDto {
  status: string;
  verified: boolean;
  note?: string;
  businessName?: string;
  website?: string;
  ownerIdDocumentUploaded: boolean;
  businessRegistrationUploaded: boolean;
  checklist: { key: string; label: string; required: boolean; done: boolean }[];
  missing: string[];
  canSubmit: boolean;
  history: { status: string; note?: string; at: ISO }[];
}

export interface StripeStatusDto {
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  accountId?: string;
  requirementsDue?: string[];
}

// ---------------------------------------------------------------- events

export type EventVisibilityDto = "public" | "private" | "invite_only" | "password";
export type EventStatusDto = "draft" | "pending_review" | "published" | "suspended" | "cancelled" | "completed";

export interface TicketTypeDto {
  id: ID;
  name: string;
  price: number;
  quantity: number;
  sold: number;
  available: number;
  minPerOrder: number;
  maxPerOrder: number;
  maxPerUser?: number;
  salesStartAt?: ISO;
  salesEndAt?: ISO;
  ageRestriction: "none" | "18+" | "21+";
  description?: string;
  accessArea: "general" | "vip" | "backstage" | "custom";
  checkoutNote?: string;
  isGuestList: boolean;
  enabled: boolean;
  hidden: boolean;
  requiresAccessCode: boolean;
  transferable: boolean;
  onSale: boolean;
  status: "available" | "popular" | "sold_out" | "locked" | "not_on_sale";
  lockReason?: string;
  groupId?: ID;
  allInPrice?: number;
  organizerNet?: number;
}

export interface TicketTypeInput {
  name: string;
  price: number;
  quantity: number;
  minPerOrder?: number;
  maxPerOrder?: number;
  maxPerUser?: number;
  salesStartAt?: string;
  salesEndAt?: string;
  ageRestriction?: "none" | "18+" | "21+";
  description?: string;
  accessArea?: "general" | "vip" | "backstage" | "custom";
  checkoutNote?: string;
  isGuestList?: boolean;
  enabled?: boolean;
  hidden?: boolean;
  accessCode?: string;
  transferable?: boolean;
  sortOrder?: number;
}

export interface TicketGroupDto {
  id: ID;
  name: string;
  description?: string;
  visibility: "visible" | "hidden";
  ticketTypeIds: ID[];
  sortOrder: number;
}
export interface TicketGroupInput {
  name: string;
  description?: string;
  visibility?: "visible" | "hidden";
  ticketTypeIds: ID[];
  sortOrder?: number;
}

export interface TicketRuleDto {
  id: ID;
  controlledTicketTypeId: ID;
  dependsOnTicketTypeId: ID;
  condition: "sells_out" | "cant_buy_until";
  active: boolean;
  preview: string;
  unlockAt?: ISO;
}
export interface TicketRuleInput {
  controlledTicketTypeId: ID;
  dependsOnTicketTypeId: ID;
  condition: "sells_out" | "cant_buy_until";
  active?: boolean;
  unlockAt?: string;
}

export interface CustomFeeDto {
  id: ID;
  name: string;
  type: "fixed" | "percentage";
  /** fixed: cents per ticket; percentage: plain percent (5 = 5%) */
  amount: number;
  scope: "entire_event" | "ticket_types";
  ticketTypeIds: ID[];
  active: boolean;
}
export type CustomFeeInput = Omit<CustomFeeDto, "id" | "ticketTypeIds" | "scope" | "active"> & {
  scope?: CustomFeeDto["scope"];
  ticketTypeIds?: ID[];
  active?: boolean;
};

export type QuestionTypeDto = "text" | "single_select" | "multi_select" | "file_upload";
export interface CheckoutQuestionDto {
  id: ID;
  question: string;
  type: QuestionTypeDto;
  options: string[];
  required: boolean;
  sortOrder: number;
  version: number;
}
export interface CheckoutQuestionInput {
  question: string;
  type: QuestionTypeDto;
  options?: string[];
  required?: boolean;
  sortOrder?: number;
}

export interface TicketValidityRuleDto {
  id: ID;
  ticketTypeId: ID;
  type: "date_time" | "date_only" | "duration";
  startAt?: ISO;
  endAt?: ISO;
  durationMinutes?: number;
}
export interface TicketValidityConfigDto { enabled: boolean; rules: TicketValidityRuleDto[] }
export interface TicketValidityInput {
  enabled: boolean;
  rules?: Omit<TicketValidityRuleDto, "id">[];
}

export interface GuestListDto {
  enabled: boolean;
  capacity: number;
  eligibility: "complete_public_profile" | "public_profile" | "anyone";
  contactCapture: "email_and_phone" | "email_only" | "phone_only";
  marketingConsent: "explicit_opt_in" | "implied" | "none";
}

export interface DoorSalesConfigDto {
  enabled?: boolean;
  ticketTypeIds?: ID[];
  tender?: "cash" | "card" | "both";
}

export interface EventTermsDto {
  version: number;
  body?: string;
  templateVersion?: number;
  customized: boolean;
  updatedAt?: ISO;
  /** PUT /events/:id/terms only: the event version after the write (send it on the next PATCH). */
  eventVersion?: number;
}
/** Stored event theme (PATCH /events/:id/theme, POST …/theme/extract, EventDto.theme). */
export interface EventThemeDto { primary?: string; secondary?: string; accent?: string; onPrimary?: string; source?: "auto" | "manual" }

export interface EventDto {
  id: ID;
  organizationId: ID;
  organization?: { id?: ID; name?: string; logo?: string; verified?: boolean; rating?: { avg?: number | null; count?: number } | null; slug?: string };
  title: string;
  slug: string;
  tagline?: string;
  description?: string;
  category?: string;
  genre?: string;
  lineup?: string;
  faqs?: string;
  rules?: string;
  dressCode?: string;
  parking?: string;
  cover?: string;
  flyer?: string;
  gallery: string[];
  startAt?: ISO;
  endAt?: ISO;
  timezone: string;
  venueName?: string;
  location?: LocationDto;
  visibility: EventVisibilityDto;
  unlocked: boolean;
  attendance: "ticketed" | "rsvp";
  showAttendeesPublic: boolean;
  guestList: GuestListDto;
  ticketTypes: TicketTypeDto[];
  ticketGroups: TicketGroupDto[];
  ticketRules?: TicketRuleDto[];
  customFees: CustomFeeDto[];
  checkoutQuestions: CheckoutQuestionDto[];
  ticketValidity?: TicketValidityConfigDto;
  confirmationMessage?: string;
  rating?: { avg?: number | null; count?: number } | null;
  priceFrom: number;
  priceFromFace?: number;
  feePayer: "buyer" | "organizer";
  doorSales?: DoorSalesConfigDto;
  terms?: EventTermsDto;
  review?: { note?: string };
  attendanceLocked: boolean;
  featured: boolean;
  currency: string;
  theme?: EventThemeDto;
  status: EventStatusDto;
  publishedAt?: ISO;
  boosted: boolean;
  stats: { views?: number; attendees?: number; ticketsSold?: number; revenue?: number; favorites?: number; [k: string]: number | undefined };
  viewer?: { favorited?: boolean; hasTicket?: boolean; rsvped?: boolean; invited?: boolean; role?: OrgRole; [k: string]: unknown };
  version: number;
  createdAt: ISO;
  updatedAt: ISO;
}

export interface EventInput {
  organizationId?: ID;
  title?: string;
  tagline?: string;
  description?: string;
  category?: string;
  genre?: string;
  lineup?: string;
  faqs?: string;
  rules?: string;
  dressCode?: string;
  parking?: string;
  cover?: string;
  flyer?: string;
  gallery?: string[];
  startAt?: string;
  endAt?: string;
  timezone?: string;
  venueName?: string;
  location?: LocationDto;
  visibility?: EventVisibilityDto;
  password?: string;
  attendance?: "ticketed" | "rsvp";
  showAttendeesPublic?: boolean;
  guestList?: Partial<GuestListDto>;
  ticketTypes?: TicketTypeInput[];
  currency?: string;
  confirmationMessage?: string;
  feePayer?: "buyer" | "organizer";
  doorSales?: DoorSalesConfigDto;
  version?: number;
}

export interface FeePreviewDto {
  current: "buyer" | "organizer";
  selectable: boolean;
  orgOverride: boolean;
  summary: string;
  options: {
    payer: "buyer" | "organizer";
    tickets: {
      ticketTypeId: ID;
      name: string;
      price: number;
      customFees: number;
      platformFee: number;
      processingFee: number;
      tax: number;
      buyerTotal: number;
      organizerNet: number;
      valid: boolean;
      error?: string;
    }[];
  }[];
  currency: string;
}

export interface InviteDto { id: ID; eventId: ID; userId?: ID; email?: string; phone?: string; status: string; createdAt: ISO }

export interface CancellationPreviewDto {
  eventId: ID;
  affectedOrders: number;
  paidOrders: number;
  paidTotal: number;
  refundableOutstanding: number;
  doorOrders: number;
  doorCollected: number;
  freeRegistrations: number;
  organizerProcessingCost: number;
  currency: string;
}
export type CancellationItemStatus = "pending" | "succeeded" | "failed" | "repayment_required" | "repaid" | "skipped";
export interface CancellationItemDto {
  id: ID;
  orderId: ID;
  orderNumber?: string;
  kind: "refund" | "door_repayment" | "free_registration";
  status: CancellationItemStatus;
  amount: number;
  refundId?: ID;
  attempts: number;
  lastError?: string;
  /** Door repayment recorded by the organizer. */
  repayment?: { method?: "cash" | "card" | "bank_transfer" | "other"; reference?: string; proofKey?: string; note?: string; recordedBy?: ID; recordedAt?: ISO };
}
export interface CancellationStatusDto {
  eventId: ID;
  status: "none" | "in_progress" | "settled";
  settledAt?: ISO;
  /** Items by status (every status present, 0 when none). */
  counts: Partial<Record<CancellationItemStatus, number>>;
  total: number;
  items: CancellationItemDto[];
}

// ---------------------------------------------------------------- orders & tickets

export type OrderStatusDto =
  | "pending"
  | "paid"
  | "expired"
  | "cancelled"
  | "refund_requested"
  | "refunded"
  | "refund_declined"
  | "partially_refunded";

export interface QuoteLineDto { ticketTypeId: ID; name: string; unitPrice: number; qty: number; lineTotal: number }
export interface FeeLineDto {
  key: "tickets" | "discount" | "custom_fee" | "platform_fee" | "processing_fee" | "tax";
  label: string;
  amount: number;
}
export interface OrderCustomFeeDto { feeId?: ID; name: string; type?: "fixed" | "percentage"; amount: number }

export interface QuoteResultDto {
  lines: QuoteLineDto[];
  quantity: number;
  subtotal: number;
  discount: number;
  promoCode?: string;
  ticketTotal: number;
  customFees: OrderCustomFeeDto[];
  customFeesTotal: number;
  platformFee: number;
  processingFee: number;
  serviceFee: number;
  tax: number;
  taxLabel?: string;
  total: number;
  currency: string;
  feeLines: FeeLineDto[];
  requiresPayment: boolean;
  termsVersion?: number;
}

export interface OrderAnswerDto {
  questionId: ID;
  question: string;
  type: QuestionTypeDto;
  questionVersion: number;
  text?: string;
  values?: string[];
  hasFile: boolean;
  filePurged?: boolean;
  fileName?: string;
}

export interface OrderDto {
  id: ID;
  orderNumber: string;
  userId: ID;
  eventId: ID;
  event?: { id?: ID; title?: string; cover?: string; startAt?: ISO; endAt?: ISO; venueName?: string; slug?: string; [k: string]: unknown };
  buyer?: { id?: ID; name?: string; firstName?: string; lastName?: string; email?: string; phone?: string; avatar?: string };
  organizationId: ID;
  source: "purchase" | "rsvp" | "complimentary" | "door";
  lines: QuoteLineDto[];
  subtotal: number;
  discount: number;
  promoCode?: string;
  customFees: OrderCustomFeeDto[];
  customFeesTotal: number;
  ticketTotal: number;
  platformFee: number;
  processingFee: number;
  serviceFee: number;
  tax: number;
  taxLabel?: string;
  total: number;
  currency: string;
  feeLines: FeeLineDto[];
  refundedAmount: number;
  breakdown?: {
    ticketTotal: number;
    customFeesTotal: number;
    platformFee: number;
    platformFeePayer: "buyer" | "organizer";
    processingFee: number;
    processingFeePayer: "buyer" | "organizer";
    tax: number;
    organizerNet: number;
    refundedAmount: number;
  };
  door?: { tender: "cash" | "card"; amountCollected: number; receiptReference?: string; collectedAt?: ISO };
  confirmationMessage?: string;
  status: OrderStatusDto;
  payment: { status?: string; method?: string; [k: string]: unknown };
  refund?: { reason?: string; note?: string; requestedAt?: ISO; decidedAt?: ISO; status?: string; [k: string]: unknown };
  contact: { email?: string; phone?: string; marketingConsent?: boolean };
  deliveryAddress?: DeliveryAddressDto;
  answers?: OrderAnswerDto[];
  trackingRef?: string;
  ticketCount: number;
  scannedCount?: number;
  tickets?: TicketDto[];
  expiresAt?: ISO;
  createdAt: ISO;
}

export interface DeliveryAddressDto {
  fullName?: string;
  phone?: string;
  country?: string;
  city?: string;
  address?: string;
  zipcode?: string;
  label?: string;
}

export interface CheckoutAnswerInput { questionId: ID; text?: string; values?: string[]; fileKey?: string; fileName?: string }
export interface OrderLineInput { ticketTypeId: ID; qty: number }
export interface ContactInput { email?: string; phone?: string; marketingConsent?: boolean }

export interface CreateOrderInput {
  eventId: ID;
  lines: OrderLineInput[];
  promoCode?: string;
  trackingRef?: string;
  accessCode?: string;
  contact?: ContactInput;
  deliveryAddress?: DeliveryAddressDto;
  paymentMethod?: "card" | "apple_pay" | "google_pay";
  acceptedTermsVersion?: number;
  answers?: CheckoutAnswerInput[];
}

export interface CreateOrderResultDto {
  order: OrderDto;
  clientSecret?: string | null;
  publishableKey?: string | null;
  requiresPayment: boolean;
  confirmationMessage?: string;
  alreadyRegistered?: boolean;
}

export interface RsvpInput {
  eventId: ID;
  ticketTypeId?: ID;
  contact?: ContactInput;
  trackingRef?: string;
  answers?: CheckoutAnswerInput[];
  acceptedTermsVersion?: number;
}

export type RefundReason = "cannot_attend" | "scheduling_conflict" | "found_better_option" | "personal_emergency" | "other";

export interface RefundDto {
  id: ID;
  orderId: ID;
  ticketIds: ID[];
  amount: number;
  status: "pending" | "succeeded" | "failed";
  source: string;
  reason?: string;
  createdAt: ISO;
}
export interface RefundableDto { captured: number; committed: number; remaining: number; refunds: RefundDto[] }

export interface TicketDto {
  id: ID;
  code: string;
  qrPayload: string;
  orderId: ID;
  orderNumber: string;
  eventId: ID;
  event?: { id?: ID; title?: string; cover?: string; startAt?: ISO; endAt?: ISO; venueName?: string; location?: LocationDto; timezone?: string; [k: string]: unknown };
  ticketTypeId: ID;
  ticketTypeName: string;
  ownerId: ID;
  holderName?: string;
  price: number;
  currency: string;
  complimentary: boolean;
  isGuestList: boolean;
  status: "valid" | "used" | "refunded" | "cancelled" | "void";
  scannedAt?: ISO;
  validity: { display?: "upcoming" | "valid" | "expired"; validFrom?: ISO; validUntil?: ISO; [k: string]: unknown };
  transferable: boolean;
  createdAt: ISO;
}

export type ScanResult =
  | "valid"
  | "already_used"
  | "invalid"
  | "wrong_event"
  | "not_valid"
  | "expired"
  | "not_yet_valid"
  | "revoked"
  | "refunded"
  | "refund_pending";

export interface ScanResultDto {
  result: ScanResult;
  ticket?: TicketDto;
  holderTickets?: string[];
  holder?: { name?: string; avatar?: string; email?: string; [k: string]: unknown };
  message?: string;
}

export interface WaitlistEntryDto {
  id: ID;
  eventId: ID;
  userId: ID;
  ticketTypeId?: ID;
  qty: number;
  position: number;
  status: "waiting" | "offered" | "converted" | "left" | "expired";
  offeredAt?: ISO;
  offerExpiresAt?: ISO;
  user?: { id?: ID; name?: string; avatar?: string; email?: string };
  createdAt: ISO;
}

// ---------------------------------------------------------------- reviews

export interface ReviewDto {
  id: ID;
  eventId: ID;
  organizationId: ID;
  rating: number;
  text?: string;
  author?: { id?: ID; name?: string; avatar?: string; anonymous?: boolean };
  edited: boolean;
  hidden?: boolean;
  createdAt: ISO;
  updatedAt: ISO;
}
export interface RatingSummaryDto { avg: number | null; count: number; distribution: Record<string, number> }
export interface MyReviewStateDto { canReview: boolean; reason?: string; review?: ReviewDto }

// ---------------------------------------------------------------- social

export interface PostAuthorDto { id: ID; name: string; avatar?: string; verified: boolean }
export interface PostMediaDto {
  url: string;
  type: "image" | "video";
  width?: number;
  height?: number;
  thumbnailUrl?: string;
  durationSec?: number;
}
export interface PostDto {
  id: ID;
  author: PostAuthorDto;
  eventId?: ID;
  event?: { id?: ID; title?: string; cover?: string };
  verifiedEvent: boolean;
  media: PostMediaDto[];
  caption?: string;
  location?: string;
  music?: { title?: string; artist?: string; url?: string };
  taggedUserIds: ID[];
  hashtags: string[];
  categories: string[];
  visibility: "public" | "followers";
  stats: { likes?: number; comments?: number; shares?: number; saves?: number; views?: number };
  viewer: { liked?: boolean; saved?: boolean; following?: boolean };
  createdAt: ISO;
}
export interface CreatePostInput {
  media: PostMediaDto[];
  caption?: string;
  location?: string;
  music?: { title?: string; artist?: string; url?: string };
  taggedUserIds?: ID[];
  hashtags?: string[];
  categories?: string[];
  visibility?: "public" | "followers";
  eventId?: ID;
  /** BUG-03: "Create verified event post"; requires eventId (400 EVENT_REQUIRED). */
  verified?: boolean;
}
/** GET /posts/verified-events (BUG-03). */
export interface VerifiedPostEventDto {
  eventId: ID;
  title: string;
  cover?: string;
  startAt?: string;
  endAt?: string;
  postableUntil: string;
}
export interface CommentDto {
  id: ID;
  postId: ID;
  parentId?: ID;
  author: PostAuthorDto;
  text: string;
  likes: number;
  replies: number;
  liked: boolean;
  createdAt: ISO;
}
export interface ToggleResultDto { active: boolean; count?: number }
export interface FollowStateDto { state: "following" | "requested" | "none"; followers: number }
export interface FollowRequestDto { id: ID; user: PublicUserDto; createdAt: ISO }
export interface ReportReceiptDto {
  receiptId: ID;
  targetType: "post" | "user" | "comment" | "event";
  targetId: ID;
  reason: string;
  status: "open" | "reviewed" | "dismissed" | "actioned";
  outcome?: string;
  submittedAt: ISO;
  resolvedAt?: ISO;
}

// ---------------------------------------------------------------- messaging & notifications

export interface AttachmentDto {
  kind: "image" | "video" | "file";
  url: string;
  name?: string;
  size?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSec?: number;
}
export interface ConversationDto {
  id: ID;
  participant: { id?: ID; name?: string; firstName?: string; lastName?: string; avatar?: string; online?: boolean; verified?: boolean; title?: string };
  lastMessage?: { text?: string; createdAt?: ISO; senderId?: ID; preview?: string };
  unread: number;
  updatedAt: ISO;
}
export interface MessageDto {
  id: ID;
  conversationId: ID;
  senderId: ID;
  text?: string;
  attachments: AttachmentDto[];
  attachment?: AttachmentDto;
  clientId?: string;
  readAt?: ISO;
  createdAt: ISO;
}
export interface NotificationDto {
  id: ID;
  type: string;
  title: string;
  body: string;
  data: Record<string, string | undefined>;
  imageUrl?: string;
  read: boolean;
  readAt?: ISO;
  createdAt: ISO;
}

// ---------------------------------------------------------------- media

export type MediaPurpose =
  | "avatar"
  | "cover"
  | "org_logo"
  | "org_cover"
  | "event_cover"
  | "event_gallery"
  | "event_flyer"
  | "post"
  | "chat_attachment"
  | "team_photo"
  | "checkout_upload"
  | "verification_document"
  | "avatar_poster";

export interface PresignResultDto {
  uploadUrl: string;
  headers: Record<string, string>;
  key: string;
  publicUrl: string;
  expiresInSeconds: number;
}
export interface MediaAssetDto { key: string; publicUrl: string; size: number; contentType?: string }
export interface AvatarResultDto { avatar: string; avatarType: "image" | "video"; avatarPoster?: string; durationSeconds?: number }
export interface CheckoutUploadResultDto { key: string; fileName?: string; contentType: string; size: number; verified: boolean; expiresAt: ISO }
export interface SignedFileDto { url: string; expiresAt: ISO; fileName?: string }

// ---------------------------------------------------------------- host tools

export interface PromoCodeDto {
  id: ID;
  organizationId: ID;
  eventId: ID;
  code: string;
  discountType: "percentage" | "fixed";
  value: number;
  appliesToTicketTypeIds: ID[];
  usageLimit?: number;
  perUserLimit?: number;
  startsAt?: ISO;
  expiresAt?: ISO;
  status: "active" | "paused";
  stats: { uses?: number; revenue?: number; discountTotal?: number; views?: number; orders?: number; [k: string]: number | undefined };
  createdAt: ISO;
}
export interface PromoCodeInput {
  code: string;
  discountType: "percentage" | "fixed";
  value: number;
  eventId: ID;
  appliesToTicketTypeIds?: ID[];
  usageLimit?: number;
  perUserLimit?: number;
  startsAt?: string;
  expiresAt?: string;
}

export interface TrackingStatsDto {
  clicks: number;
  uniqueClicks: number;
  orders: number;
  tickets: number;
  revenue: number;
  netRevenue: number;
  refunds: number;
  conversion: number;
}
export interface TrackingLinkDto {
  id: ID;
  organizationId: ID;
  eventId: ID;
  campaign: string;
  label?: string;
  destination: "event_page" | "checkout" | "organization_page";
  ref: string;
  /** Where the link is shared (reporting only); "other" when not set. */
  channel: TrackingChannel;
  /** Last recorded click. */
  lastClickAt: ISO | null;
  /** Last attributed paid order. */
  lastOrderAt: ISO | null;
  /** "Last Activity": the later of lastClickAt and lastOrderAt. */
  lastActivityAt: ISO | null;
  url: string | null;
  publishable: boolean;
  deletable: boolean;
  stats: TrackingStatsDto;
  active: boolean;
  deactivatedAt?: ISO;
  createdAt: ISO;
}
export interface TrackingPerformanceDto extends TrackingLinkDto {
  period: "7d" | "30d" | "90d" | "all";
  periodLabel: string;
  timezone: string;
  fromDate?: string | null;
  toDate: string;
  periodStats: { clicks: number; orders: number; tickets: number; netSales: number; grossSales: number; conversion: number };
  /** Days with at least one click (event-local YYYY-MM-DD), ascending. The API has no daily sales series. */
  clicksByDay: { date: string; clicks: number }[];
}
export interface RecordClickResultDto { eventId: ID | null; ref: string | null; attributed: boolean }

export interface SmsBlastDto {
  id: ID;
  organizationId: ID;
  eventId?: ID;
  scope: "event" | "all";
  audience: "current" | "past" | "both";
  text: string;
  message: string;
  encoding: "GSM-7" | "UCS-2";
  segmentsPerMessage: number;
  segmentCost: number;
  recipientCount: number;
  estimatedSegments: number;
  estimatedCost: number;
  actualSegments: number;
  actualCost: number;
  counts: { sent: number; delivered: number; failed: number; skipped: number; pending: number };
  status: "pending_review" | "queued" | "sending" | "completed" | "failed" | "rejected" | "cancelled";
  view: "pending" | "active" | "completed" | "rejected";
  reviewReasons: string[];
  reviewDetails: string[];
  approved: boolean;
  reviewNote?: string;
  lastError?: string;
  editable: boolean;
  sendable: boolean;
  createdAt: ISO;
}
export interface SmsBlastInput { scope?: "event" | "all"; eventId?: ID; audience?: "current" | "past" | "both"; message: string }
export interface SmsPreviewDto {
  recipients: number;
  excludedNoConsent: number;
  excludedSuppressed: number;
  eventsInScope: number;
  encoding?: "GSM-7" | "UCS-2";
  segmentsPerMessage?: number;
  totalSegments?: number;
  segmentCost: number;
  expectedSpend?: number;
  dailySegmentCap: number;
  segmentsUsedToday: number;
  segmentsRemainingToday: number;
  capResetsAt: ISO;
  marketingBalance: number;
  sufficientBalance?: boolean;
  withinDailyCap?: boolean;
  requiresReview?: boolean;
  reviewReasons?: string[];
  reviewDetails?: string[];
  senderBlocked: boolean;
  topUpHint?: string;
}
export interface SmsUsageDto {
  dailySegmentCap: number;
  segmentsUsedToday: number;
  segmentsRemainingToday: number;
  capResetsAt: ISO;
  segmentCost: number;
  marketingBalance: number;
  marketingReserved: number;
  senderBlocked: boolean;
  senderBlockedReason?: string;
}

export interface BoostDto {
  id: ID;
  organizationId: ID;
  eventId: ID;
  durationDays: number;
  amount: number;
  currency: string;
  funding: "wallet" | "card";
  startMode: "immediately" | "scheduled";
  requestedStartAt?: ISO;
  startAt?: ISO;
  endAt?: ISO;
  status: "pending_payment" | "pending_review" | "scheduled" | "active" | "completed" | "rejected" | "stopped" | "failed" | "cancelled";
  source: string;
  clientSecret?: string;
  publishableKey?: string;
  /** Package price is final (always 0). */
  tax?: number;
  paidAt?: ISO;
  reviewNote?: string;
  settlement?: { refundAmount: number; consumedAmount: number; unusedDays: number; settledAt?: ISO; refundError?: string };
  /** Reach during the window the boost actually ran (zeros before it starts). */
  performance?: BoostPerformanceDto;
  createdAt: ISO;
}
export interface BoostPerformanceDto {
  /** Times the event was shown in discovery while boosted. */
  impressions: number;
  /** Event page views during the boost window. */
  clicks: number;
  orders: number;
  tickets: number;
  /** cents */
  revenue: number;
  /** orders / clicks × 100, one decimal */
  conversion: number;
  from: ISO | null;
  to: ISO | null;
}
export interface BoostPackagesDto { packages: { days: number; price: number }[]; minBudget: number; currency: string }
export interface BoostQuoteDto { durationDays: number; amount: number; currency: string; pricePerDay: number; availableDurations: number[] }

export interface DoorQuoteResultDto { subtotal: number; customFeesTotal: number; total: number; currency: string }
/** A door sale (POST /events/:id/door-sales result and GET /events/:id/door-sales rows). */
export interface DoorSaleOrderDto {
  id: ID;
  orderNumber: string;
  tender: "cash" | "card";
  amountCollected: number;
  receiptReference?: string;
  total: number;
  currency: string;
  ticketCount: number;
  lines?: QuoteLineDto[];
  customFees?: OrderCustomFeeDto[];
  customFeesTotal?: number;
  holderName?: string;
  buyerEmail?: string;
  buyerPhone?: string;
  /** Team member who sold it. */
  operator?: { id: ID; name: string; avatar?: string };
  deviceId?: string;
  /** Tickets of this sale already scanned. */
  scannedCount?: number;
  createdAt: ISO;
}
export interface DoorSaleResultDto {
  order: DoorSaleOrderDto;
  tickets: TicketDto[];
  replayed: boolean;
}
export interface SalesBucketDto { orders: number; tickets: number; gross: number; refunded: number }
export interface SalesSummaryDto {
  online: SalesBucketDto;
  door: { cash?: SalesBucketDto; card?: SalesBucketDto; total?: SalesBucketDto } & Partial<SalesBucketDto>;
  rsvp: SalesBucketDto;
  complimentary: SalesBucketDto;
  total: SalesBucketDto;
  currency: string;
}

export interface WalletDto {
  currency: string;
  pendingEarnings: number;
  held: number;
  available: number;
  reserved: number;
  owed: number;
  paidOut: number;
  withdrawable: number;
  marketing: number;
  marketingReserved: number;
  minimumWithdrawal: number;
  payoutAccountReady: boolean;
  payoutAccount: { connected: boolean; detailsSubmitted: boolean; payoutsEnabled: boolean; onboardingRequired: boolean };
  withdrawal: { canWithdraw: boolean; maxAmount: number; minimum: number; reasons: string[] };
  events: {
    eventId?: ID | { id?: ID };
    eventTitle?: string;
    endAt?: ISO;
    pending: number;
    available: number;
    reserved: number;
    held: boolean;
    maturesAt?: ISO;
  }[];
}
export interface WalletTransactionDto {
  id: ID;
  type: string;
  amount: number;
  lines: { account: string; amount: number; eventId?: ID }[];
  eventId?: ID;
  orderId?: ID;
  refType?: string;
  refId?: ID;
  createdAt: ISO;
}
export interface StatusChangeDto { status: string; at: ISO; by?: string; reason?: string }
export interface WithdrawalDto {
  id: ID;
  organizationId: ID;
  requestedBy: string;
  amount: number;
  currency: string;
  status: "pending" | "on_hold" | "rejected" | "cancelled" | "processing" | "transferred" | "failed" | "paid";
  allocations: { eventId: ID; amount: number }[];
  holdReason?: string;
  rejectReason?: string;
  failureReason?: string;
  stripeTransferId?: string;
  transferredAt?: ISO;
  paidAt?: ISO;
  history: StatusChangeDto[];
  createdAt: ISO;
}
export interface DepositDto {
  id: ID;
  organizationId: ID;
  requestedBy: string;
  amount: number;
  currency: string;
  status: "payment_pending" | "pending_review" | "approved" | "rejected" | "refund_pending" | "refunded" | "refund_failed" | "payment_failed";
  paidAt?: ISO;
  reviewedAt?: ISO;
  rejectReason?: string;
  lastFailureReason?: string;
  history: StatusChangeDto[];
  createdAt: ISO;
}
/** GET /organizations/:orgId/stripe/balance (raw Stripe view, cents per currency). */
export interface StripeBalanceDto { available: { amount: number; currency: string }[]; pending: { amount: number; currency: string }[] }
export interface StripePayoutDto {
  id: string;
  amount: number;
  currency: string;
  status: "paid" | "pending" | "in_transit" | "canceled" | "failed";
  arrivalDate: ISO;
  createdAt: ISO;
  method: "standard" | "instant";
  description: string | null;
}
/** Stripe cursor list: pass the last id as startingAfter while hasMore. */
export interface StripePayoutListDto { data: StripePayoutDto[]; hasMore: boolean }
export interface CreateDepositResultDto { deposit: DepositDto; clientSecret?: string | null; publishableKey?: string | null }

export interface ScannerDeviceDto {
  deviceId: string;
  name?: string;
  userId: ID;
  authorizedUntil: ISO;
  revokedAt?: ISO;
  revokeReason?: string;
  lastRosterAt?: ISO;
  lastSyncAt?: ISO;
  createdAt: ISO;
}
/** deviceKey is a base64 secret shown once (re-registering rotates it). */
export interface RegisteredDeviceDto {
  deviceId: string;
  deviceKey: string;
  authorizedUntil: ISO;
  /** AES-256-GCM, key = HKDF-SHA256(deviceKey bytes, salt = eventId utf8, info = "nest-roster-v1", 32 bytes). */
  encryption: { alg: string; kdf: string; salt: string; info: string };
}
export interface EncryptedRosterDto {
  alg: string;
  kdf: string;
  salt: string;
  info: string;
  iv: string;
  tag: string;
  ciphertext: string;
  generatedAt: ISO;
  ticketCount: number;
}
/** Decrypted EncryptedRosterDto.ciphertext. */
export interface OfflineRosterDto {
  version: number;
  eventId: ID;
  event: { title: string; startAt?: ISO; endAt?: ISO; timezone?: string };
  /** Server time the roster was built. */
  syncAt: ISO;
  /** The device may scan offline until this time. */
  authorizedUntil: ISO;
  /** `NEST2|ticketId|eventId|code|sig`, sig = base64url(HMAC-SHA256(base64decode(key), "ticketId|eventId|code"))[0..22]. */
  qr: { format: string; alg: string; key: string };
  tickets: {
    id: ID;
    /** sha256 hex of the ticket code */
    codeHash: string;
    ticketTypeId: ID;
    ticketTypeName: string;
    holderName?: string;
    status: string;
    revoked: boolean;
    refunded: boolean;
    refundPending: boolean;
    checkedIn: boolean;
    validFrom?: ISO;
    validUntil?: ISO;
  }[];
}
export type OfflineScanOutcome = "accepted" | "duplicate" | "revoked" | "invalid" | "expired";
export interface OfflineScanInput { scanId: string; code: string; scannedAt: string; sequence: number }
export interface OfflineSyncResultDto {
  results: { scanId: string; outcome: OfflineScanOutcome; ticketId?: ID; conflictWith?: string; reason?: string; scannedAt: ISO }[];
  accepted: number;
  syncAt: ISO;
}
export interface ScanConflictDto {
  scanId: string;
  deviceId: string;
  ticketId?: ID;
  outcome: OfflineScanOutcome;
  conflictWith?: string;
  reason?: string;
  scannedAt: ISO;
  receivedAt: ISO;
}

/** Shapes the API documents as "no body"/free-form; typed loosely. */
export type AnyRecord = Record<string, unknown>;

// ---------------------------------------------------------------- routes found in the backend source (not in API-WEB.md)

export interface UserEventCardDto {
  id: ID;
  title: string;
  slug?: string;
  cover?: string;
  startAt: ISO;
  endAt?: ISO;
  timezone?: string;
  venueName?: string;
  city?: string;
  category?: string;
  status: string;
  organizationId?: ID;
  priceFrom?: number;
  currency?: string;
  past: boolean;
}

export interface MyTeamInviteDto {
  id: ID;
  organizationId: ID;
  organizationName: string;
  organizationLogo?: string;
  organizationVerified: boolean;
  role: "event_manager" | "door_manager";
  eventIds: ID[];
  canSellAtDoor: boolean;
  invitedByName?: string;
  status: "pending";
  expiresAt: ISO;
  createdAt: ISO;
}

export interface BoostSummaryDto {
  total: number;
  active: number;
  pending: number;
  /** cents */
  spent: number;
  /** Sum over every boost that ran (from/to = earliest start / latest end). */
  performance: BoostPerformanceDto;
}

export type TrackingChannel =
  | "instagram"
  | "tiktok"
  | "snapchat"
  | "facebook"
  | "x"
  | "youtube"
  | "email"
  | "sms"
  | "website"
  | "influencer"
  | "qr"
  | "other";
