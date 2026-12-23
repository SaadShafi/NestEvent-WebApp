export type Role = "guest" | "organizer";

export interface SocialLinks {
  instagram?: string;
  x?: string;
  youtube?: string;
  snapchat?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface LocationValue extends Partial<GeoPoint> {
  address: string;
  country?: string;
  /** ISO 3166-1 alpha-2 from the geocoder, when known. */
  countryCode?: string;
  city?: string;
  zipcode?: string;
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  avatar?: string;
  cover?: string;
  title?: string;
  bio?: string;
  location?: LocationValue;
  social?: SocialLinks;
  interests?: string[];
  rating?: number;
  verified?: boolean;
  role: Role;
  stats?: { posts: number; followers: number; followings: number };
}

export interface Organization {
  id: string;
  name: string;
  type: string;
  description?: string;
  categories: string[];
  logo?: string;
  cover?: string;
  email?: string;
  phone?: string;
  social?: SocialLinks;
  location?: LocationValue;
  rating?: number;
  ratingCount?: string;
  followers?: string;
  verified?: boolean;
  team?: TeamMember[];
  ownerId?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "Event Manager" | "Door Manager";
  avatar?: string;
}

export interface TicketType {
  id: string;
  name: string;
  price: number;
  quantity: number;
  startTime?: string;
  endTime?: string;
  minPerOrder: number;
  maxPerOrder: number;
  ageRestriction?: string;
  description?: string;
  accessArea?: string;
  notes?: string;
  saleEnds?: string;
  // API fields
  /** Advertised all-in price (buyer-paid fees included), dollars. */
  allInPrice?: number;
  sold?: number;
  available?: number;
  status?: "available" | "popular" | "sold_out" | "locked" | "not_on_sale";
  lockReason?: string;
  hidden?: boolean;
  isGuestList?: boolean;
  enabled?: boolean;
}

export type EventVisibility =
  | "public"
  | "private"
  | "invite-only"
  | "password";

export type EventStatus = "live" | "draft" | "past";

export interface EventItem {
  id: string;
  title: string;
  category: string;
  subtitle?: string;
  tagline?: string;
  description: string;
  faqs?: string;
  rules?: string;
  dressCode?: string;
  parking?: string;
  cover: string;
  flyer?: string;
  gallery?: string[];
  organizationId: string;
  organizerName: string;
  organizerLogo?: string;
  organizerRating?: number;
  organizerRatingCount?: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  location: LocationValue;
  price: number;
  guests: number;
  ticketTypes: TicketType[];
  attendance: "ticketed" | "rsvp";
  visibility: EventVisibility;
  password?: string;
  guestList?: {
    enabled: boolean;
    capacity: number;
    eligibility: string;
    contactCapture: string;
    marketingConsent: string;
  };
  status: EventStatus;
  boosted?: boolean;
  ownerId?: string;
  createdAt?: string;
  // Create Event wizard extras (Figma: Ticket Groups, Ticket Rules, Custom Checkout Fees,
  // Checkout Questions, Confirmation Message, Invite Guests)
  ticketGroups?: TicketGroup[];
  ticketRules?: TicketRule[];
  fees?: CheckoutFee[];
  questions?: CheckoutQuestion[];
  confirmationMessage?: string;
  invitedGuests?: string[];
  // Event management (Figma: Door Sales, Ticket Validity, Promo codes, Tracking links)
  doorSales?: DoorSalesSettings;
  validity?: { enabled: boolean; rules: ValidityRule[] };
  promoCodes?: PromoCode[];
  trackingLinks?: TrackingLink[];
  // API fields
  slug?: string;
  timezone?: string;
  startAt?: string;
  endAt?: string;
  /** Raw API status (draft | pending_review | published | suspended | cancelled | completed). */
  apiStatus?: string;
  version?: number;
  feePayer?: "buyer" | "organizer";
  terms?: { version: number; body?: string };
  unlocked?: boolean;
  favorited?: boolean;
  rating?: number | null;
  ratingCount?: number;
  genre?: string;
  lineup?: string;
}

export interface TicketGroup {
  id: string;
  name: string;
  description?: string;
  visible: boolean;
  ticketIds: string[];
}

export type TicketRuleCondition = "sells-out" | "limit";

/** "<ticket> becomes available after <dependsOn> sells out / hits its buy limit". */
export interface TicketRule {
  id: string;
  ticketId: string;
  dependsOnId: string;
  condition: TicketRuleCondition;
  enabled: boolean;
}

export interface CheckoutFee {
  id: string;
  name: string;
  kind: "fixed" | "percent";
  amount: number;
  applyTo: "event" | "tickets";
  ticketIds?: string[];
  enabled: boolean;
}

export type QuestionType = "text" | "single" | "multi" | "file";

export interface CheckoutQuestion {
  id: string;
  label: string;
  type: QuestionType;
  options?: string[];
  required: boolean;
}

/** Guest answers to an event's checkout questions, keyed by question id. */
export type CheckoutAnswers = Record<string, string | string[]>;

export interface DoorSalesSettings {
  enabled: boolean;
  ticketIds: string[];
  payment: "cash" | "card" | "both";
  issuance: "qr" | "printed";
}

export type ValidityType = "datetime" | "date" | "duration";

export interface ValidityRule {
  id: string;
  ticketId: string;
  type: ValidityType;
  /** ISO local date-time (or date) — for "duration", `hours` is used instead. */
  from?: string;
  until?: string;
  hours?: number;
}

export interface PromoCode {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  value: number;
  appliesTo: "all" | "selected";
  ticketIds?: string[];
  usageLimit: number;
  perUserLimit: number;
  starts: string;
  expires: string;
  uses: number;
  paused?: boolean;
  /** running totals for Promo Code Detail */
  revenue?: number;
  discounted?: number;
  views?: number;
}

export type TrackingSource =
  | "Instagram"
  | "TikTok"
  | "Snapchat"
  | "Share"
  | "Community"
  | "Email"
  | "Message"
  | "Link"
  | "Other";

export interface TrackingLink {
  id: string;
  name: string;
  source: TrackingSource;
  url: string;
  clicks: number;
  sales: number;
  revenue: number;
  createdAt: string;
  lastActivity?: string;
}

export interface CartLine {
  ticketTypeId: string;
  qty: number;
}

export interface OrderTicket {
  id: string;
  ticketTypeId: string;
  ticketTypeName: string;
  qty: number;
  unitPrice: number;
  code: string;
  // API fields (one OrderTicket per issued ticket when loaded from the API)
  qrPayload?: string;
  status?: "valid" | "used" | "refunded" | "cancelled" | "void";
  holderName?: string;
  validity?: { display?: "upcoming" | "valid" | "expired"; validFrom?: string; validUntil?: string };
  scannedAt?: string;
}

export interface Order {
  id: string;
  eventId: string;
  tickets: OrderTicket[];
  total: number;
  tax: number;
  createdAt: string;
  address?: DeliveryAddress;
  promo?: string;
  fees?: { name: string; amount: number }[];
  answers?: CheckoutAnswers;
  /** "door" = sold in person by the organizer (Door Sales). */
  channel?: "online" | "door";
  payment?: "cash" | "card";
  // API fields
  orderNumber?: string;
  status?: string;
  source?: "purchase" | "rsvp" | "complimentary" | "door";
  discount?: number;
  feeLines?: { label: string; amount: number; key: string }[];
  refundedAmount?: number;
  confirmationMessage?: string;
  buyer?: { name?: string; email?: string; phone?: string; avatar?: string };
  event?: { title?: string; cover?: string; startAt?: string };
}

export interface DeliveryAddress {
  fullName: string;
  phone: string;
  dialCode: string;
  country: string;
  city: string;
  location: LocationValue;
  zipcode: string;
  label: "Home" | "Office";
  isDefault: boolean;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  createdAt: string;
  title: string;
  caption: string;
  media: { url: string; type: "image" | "video" }[];
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  eventId?: string;
  isPublic?: boolean;
  location?: string;
  verifiedEvent?: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt: string;
  likes: number;
  replies?: Comment[];
}

export interface Conversation {
  id: string;
  participantId: string;
  name: string;
  subtitle: string;
  avatar?: string;
  online?: boolean;
  unread: number;
  lastAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  attachment?: { url: string; name: string; type: string };
  createdAt: string;
  read?: boolean;
}

export interface Person {
  id: string;
  name: string;
  avatar: string;
  title?: string;
  followers?: string;
  verified?: boolean;
  location?: string;
  bio?: string;
  rating?: number;
  social?: SocialLinks;
  stats?: { posts: number; followers: string; followings: number };
  gallery?: string[];
  cover?: string;
}

export interface Rsvp {
  eventId: string;
  email: string;
  phone: string;
  marketing: boolean;
  answers?: CheckoutAnswers;
  createdAt: string;
}

export type GuestRefundStatus = "pending" | "refunded" | "declined";

/** A refund the signed-in guest asked for on one of their orders. */
export interface GuestRefund {
  id: string;
  orderId: string;
  eventId: string;
  reason: string;
  details: string;
  status: GuestRefundStatus;
  createdAt: string;
}

/** An invite to join an organization's team (Figma "Team Invitation"). */
export interface TeamInvitation {
  id: string;
  organizationId: string;
  organizationName: string;
  invitedBy: string;
  role: TeamMember["role"];
  status: "pending" | "accepted" | "declined";
  createdAt: string;
}

export type CampaignStatus = "active" | "completed" | "rejected";

/** Figma "SMS Blast": a text message to attendees. */
export interface SmsBlast {
  id: string;
  title: string;
  message: string;
  audience: "current" | "past" | "both";
  scope: "event" | "all";
  eventId?: string;
  consentOnly: boolean;
  recipients: number;
  delivered: number;
  failed: number;
  pending: number;
  status: CampaignStatus;
  createdAt: string;
}

/** Figma "Boost Event": paid discovery priority for an event. */
export interface BoostCampaign {
  id: string;
  eventId: string;
  days: number;
  dailyBudget: number;
  total: number;
  startsAt: string;
  status: CampaignStatus;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface Review {
  id: string;
  eventId: string;
  organizationId: string;
  authorName: string;
  authorAvatar?: string;
  anonymous?: boolean;
  rating: number;
  text: string;
  createdAt: string;
}
