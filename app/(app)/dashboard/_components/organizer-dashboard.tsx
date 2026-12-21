"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { eventFromApi, memberFromApi } from "@/lib/api/mappers";
import { compact } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { EventItem, Organization, TeamMember } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Select } from "@/components/ui/form";
import { Avatar, EmptyState, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  IconAnalytics,
  IconChevronRight,
  IconClock,
  IconEdit,
  IconEye,
  IconLink,
  IconMail,
  IconPhone,
  IconPlus,
  IconPromo,
  IconStar,
  IconTrash,
} from "@/components/ui/icons";
import { BarChart } from "./charts";
import { IconDollar, IconFlash, IconSpark, IconTrendUp, IconWallet } from "./dashboard-icons";
import {
  compactMoney,
  conversionRate,
  eventStats,
  isoDay,
  isMyOrg,
  parseAnalytics,
  parseDashboard,
  sumStats,
  type AnalyticsData,
  type DashboardData,
} from "./org-stats";

type Tab = "events" | "organizations" | "team" | "analytics" | "marketing";

const TABS: { value: Tab; label: string }[] = [
  { value: "events", label: "Events" },
  { value: "organizations", label: "Organizations" },
  { value: "team", label: "Team" },
  { value: "analytics", label: "Analytics" },
  { value: "marketing", label: "Marketing Hub" },
];

const FALLBACK_COVER = "/images/posters/crowd.jpg";

/** Small orange glyph above a stat value (StatsRow.StatIcon in the mobile app). */
function StatIcon({ children, circle }: { children: ReactNode; circle?: boolean }) {
  return (
    <span
      className={cn(
        "grid h-8 w-8 place-items-center text-accent",
        circle ? "rounded-full border-[1.5px] border-accent bg-black/20" : "rounded-[8px] bg-accent/15",
      )}
    >
      {children}
    </span>
  );
}

function StatTile({ icon, value, label, glass }: { icon: ReactNode; value: string; label: string; glass?: boolean }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-[20px] p-3 sm:p-4",
        glass ? "border border-white/15 bg-black/35 backdrop-blur" : "bg-surface",
      )}
    >
      <span className="mb-2">{icon}</span>
      <span className="truncate text-[18px] font-semibold text-text sm:text-[24px]">{value}</span>
      <span className="truncate text-xs text-muted sm:text-sm">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

/** Figma stat tile: dark bordered card, orange-outlined icon circle, value + label. */
function HeaderStat({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="flex h-full min-w-0 flex-col rounded-[20px] border border-white/20 bg-gradient-to-b from-[#1c1c1c] to-[#101010] p-3 sm:rounded-[24px] sm:px-5 sm:pb-4 sm:pt-4">
      <span className="grid h-8 w-8 place-items-center rounded-full border border-accent/70 bg-black/30 text-accent sm:h-9 sm:w-9">{icon}</span>
      <span className="mt-3 truncate text-[18px] font-bold leading-none text-text sm:mt-4 sm:text-[24px]">{value}</span>
      <span className="mt-1.5 truncate text-[11px] text-text/90 sm:mt-2 sm:text-sm">{label}</span>
    </div>
  );
}

/** Figma: "Dashboard" + subtitle + tabs on the left, Events / Tickets Sold / Earnings tiles on the right. */
function DashboardHeader({
  events,
  dash,
  tabs,
  switcher,
}: {
  events: EventItem[];
  /** GET /organizations/:orgId/dashboard totals; null while loading / unavailable */
  dash: DashboardData | null;
  tabs: ReactNode;
  switcher?: ReactNode;
}) {
  const derived = useMemo(() => sumStats(events.map((e) => eventStats(e))), [events]);
  const totals = dash ? { events: dash.events || events.length, sold: dash.sold, revenue: dash.revenue } : { events: events.length, ...derived };

  return (
    <section className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
      <div className="flex min-w-0 flex-col">
        <h1 className="text-[26px] font-semibold text-text">Dashboard</h1>
        <p className="mt-1 text-[15px] text-text/90">Monitor Complaints and Search for User Issues</p>
        {switcher && <div className="mt-4 sm:max-w-[320px]">{switcher}</div>}
        <div className="mt-6 xl:mt-12">{tabs}</div>
      </div>
      <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-4 xl:w-auto xl:grid-cols-[repeat(3,150px)]">
        <HeaderStat value={compact(totals.events)} label="Events" icon={<IconStar size={17} />} />
        <HeaderStat value={compact(totals.sold)} label="Tickets Sold" icon={<IconStar size={17} />} />
        <Link href="/organizer/wallet" className="min-w-0 rounded-[24px] transition hover:brightness-110" aria-label="Earnings — open wallet">
          <HeaderStat value={compactMoney(totals.revenue)} label="Earnings" icon={<IconDollar size={17} />} />
        </Link>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Organizations                                                       */
/* ------------------------------------------------------------------ */

function OrganizationTile({ org }: { org: Organization }) {
  const cover = org.cover ?? FALLBACK_COVER;
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-[28px] bg-surface-2 transition hover:-translate-y-0.5">
      <div className="relative aspect-[16/10] w-full bg-surface-3">
        <Image src={cover} alt="" fill sizes="(max-width: 640px) 100vw, 400px" className="object-cover" unoptimized={cover.startsWith("/uploads")} />
        <span className="absolute left-3 top-3 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white">{org.type}</span>
      </div>
      <div className="flex flex-col gap-1 p-4">
        <Link href={`/organizations/${org.id}`} className="line-clamp-1 text-[17px] font-semibold text-text after:absolute after:inset-0">
          {org.name} Organizer
        </Link>
        <span className="text-xs text-dim">
          {org.categories[0] ?? org.type} · {org.followers ?? "0"} followers
        </span>
        <div className="mt-2 flex items-center gap-2.5">
          <Avatar src={org.logo} alt={org.name} size={30} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-text">{org.name}</span>
            <span className="inline-flex items-center gap-1 text-xs">
              <IconStar size={12} className="text-accent" />
              <span className="font-medium text-accent">{(org.rating ?? 0).toFixed(1)}</span>
              <span className="text-dim">({org.ratingCount ?? "0"})</span>
            </span>
          </div>
        </div>
      </div>
      {/* Sits above the stretched name link */}
      <Link
        href={`/organizer/organization/${org.id}/details`}
        className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#0d0d0d] transition hover:bg-[#e9e9e9]"
      >
        <IconEdit size={12} />
        Edit
      </Link>
    </div>
  );
}

function CreateOrganizationTile() {
  return (
    <Link
      href="/organizer/organization/new"
      className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-[28px] border-[1.5px] border-dashed border-accent p-6 text-center transition hover:bg-accent/5"
    >
      <span className="mb-1 grid h-13 w-13 place-items-center rounded-full bg-accent/15 text-accent">
        <IconPlus size={24} />
      </span>
      <span className="text-[17px] font-semibold text-text">Create Organization</span>
      <span className="max-w-[240px] text-xs text-dim">Add a new promoter, venue or collective profile</span>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Team                                                                */
/* ------------------------------------------------------------------ */

function TeamCard({ member, orgName, editHref, onDelete }: { member: TeamMember; orgName: string; editHref: string; onDelete: () => void }) {
  return (
    <div className="flex flex-col gap-4 rounded-[24px] bg-surface-2 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar src={member.avatar} alt={member.name} size={48} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[16px] font-semibold text-text">{member.name}</span>
          <span className="truncate text-xs text-muted">
            {member.role} · {orgName}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <Link href={editHref} className="inline-flex items-center gap-1.5 text-sm text-text hover:underline">
            <IconEdit size={14} />
            Edit
          </Link>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 text-sm text-danger hover:underline">
            <IconTrash size={14} />
            Delete
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-text">
        <span className="inline-flex min-w-0 items-center gap-2">
          <IconPhone size={15} className="shrink-0 text-accent" />
          <span className="truncate">{member.phone}</span>
        </span>
        <span className="inline-flex min-w-0 items-center gap-2">
          <IconMail size={15} className="shrink-0 text-accent" />
          <span className="truncate">{member.email}</span>
        </span>
      </div>
    </div>
  );
}

type Member = ReturnType<typeof memberFromApi>;

function TeamTab({ orgs }: { orgs: Organization[] }) {
  const toast = useToast();
  const [pending, setPending] = useState<{ member: Member; org: Organization } | null>(null);
  const [removing, setRemoving] = useState(false);
  // GET /organizations/:orgId/members for every organization (members + pending invites, owner excluded)
  const [byOrg, setByOrg] = useState<Record<string, Member[]> | null>(null);
  const orgKey = orgs.map((o) => o.id).join(",");

  useEffect(() => {
    let alive = true;
    const ids = orgKey ? orgKey.split(",") : [];
    Promise.all(ids.map((id) => api.organizations.members(id).then((list) => [id, list.filter((m) => m.role !== "owner").map(memberFromApi)] as const).catch(() => [id, []] as const)))
      .then((pairs) => alive && setByOrg(Object.fromEntries(pairs)));
    return () => {
      alive = false;
    };
  }, [orgKey]);

  const members = orgs.flatMap((org) => (byOrg?.[org.id] ?? []).map((member) => ({ member, org })));
  const addHref = orgs[0] ? `/organizer/organization/${orgs[0].id}/team` : "/organizer/organization/new";

  const remove = async () => {
    if (!pending) return;
    setRemoving(true);
    try {
      if (pending.member.kind === "invite") await api.organizations.revokeInvite(pending.org.id, pending.member.id);
      else await api.organizations.removeMember(pending.org.id, pending.member.id);
      setByOrg((m) => (m ? { ...m, [pending.org.id]: (m[pending.org.id] ?? []).filter((x) => x.id !== pending.member.id) } : m));
      setPending(null);
      toast("Team member removed", "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setRemoving(false);
    }
  };

  if (!byOrg) return <Spinner />;

  return (
    <div className="flex flex-col gap-4">
      {members.length === 0 ? (
        <EmptyState title="No team members" sub="Add door managers and event managers to help run your events." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {members.map(({ member, org }) => (
            <TeamCard
              key={`${org.id}-${member.id}`}
              member={member}
              orgName={org.name}
              editHref={`/organizer/organization/${org.id}/team`}
              onDelete={() => setPending({ member, org })}
            />
          ))}
        </div>
      )}
      <Button href={addHref} variant="outline" className="self-start border-accent text-accent hover:bg-accent/10" icon={<IconPlus size={18} />}>
        Add team member
      </Button>

      <Modal open={!!pending} onClose={() => setPending(null)} title="Remove team member">
        <p className="text-sm text-muted">
          Remove <span className="font-semibold text-text">{pending?.member.name}</span> from your team? They will lose access to your events.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button variant="danger" icon={<IconTrash size={16} />} loading={removing} onClick={() => void remove()}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** GET /organizations/:orgId/analytics (last 30 days, optionally one event): tiles, weekly visits, sales, promo. */
function AnalyticsTab({ orgId, events }: { orgId: string; events: EventItem[] }) {
  const toast = useToast();
  const [eventId, setEventId] = useState("");
  const selected = events.find((e) => e.id === eventId);
  const key = `${orgId}:${eventId}`;
  const [res, setRes] = useState<{ key: string; data: AnalyticsData | null } | null>(null);

  useEffect(() => {
    let alive = true;
    api.organizations
      .analytics(orgId, { from: isoDay(29), to: isoDay(0), granularity: "day", eventId: eventId || undefined })
      .then((raw) => alive && setRes({ key, data: parseAnalytics(raw) }))
      .catch((e) => {
        if (!alive) return;
        setRes({ key, data: null });
        toast(errorMessage(e, "Could not load analytics"), "error");
      });
    return () => {
      alive = false;
    };
  }, [orgId, eventId, key, toast]);

  const loading = !res || res.key !== key;
  const a = loading ? null : res.data;
  const stats = {
    revenue: a?.revenue ?? 0,
    visits: a?.views ?? 0,
    sold: a?.sold ?? 0,
    promo: a?.promoRevenue ?? 0,
  };

  // last 7 days of the daily series (page views), one bar per weekday
  const week = useMemo(() => {
    const byDay = new Map((a?.series ?? []).map((p) => [p.label.slice(0, 10), p.views]));
    return Array.from({ length: 7 }, (_, i) => {
      const day = isoDay(6 - i);
      const value = byDay.get(day) ?? 0;
      return { label: WEEKDAY[new Date(`${day}T12:00:00`).getDay()], value, tooltip: compact(value) };
    });
  }, [a]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:max-w-[420px]">
        <span className="text-sm font-medium text-text">Individual Event Analytics</span>
        <Select
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          options={[{ value: "", label: "All events" }, ...events.map((e) => ({ value: e.id, label: e.title }))]}
        />
        {loading && <Spinner className="h-5 w-5" />}
      </div>

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <StatTile
          value={compactMoney(stats.revenue)}
          label="Revenue"
          icon={
            <StatIcon>
              <IconWallet size={16} />
            </StatIcon>
          }
        />
        <StatTile
          value={compact(stats.visits)}
          label="Views"
          icon={
            <StatIcon>
              <IconEye size={16} />
            </StatIcon>
          }
        />
        <StatTile
          value={a?.conversion != null ? `${a.conversion.toFixed(1)}%` : conversionRate(stats.sold, stats.visits)}
          label="Conversion"
          icon={
            <StatIcon>
              <IconTrendUp size={16} />
            </StatIcon>
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-2">
          <span className="text-sm text-dim">Page visits this week</span>
          <BarChart data={week} />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-1">
          <div className="flex min-h-[156px] flex-col justify-between rounded-[24px] bg-accent p-4 sm:p-5">
            <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#ffd4b8] text-black">
              <IconClock size={22} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Sales Over Time</p>
              <p className="truncate text-[24px] font-semibold text-white sm:text-[28px]">{compactMoney(stats.revenue)}</p>
            </div>
          </div>
          <div className="flex min-h-[156px] flex-col justify-between rounded-[24px] bg-surface p-4 sm:p-5">
            <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#d9d9d9] text-black">
              <IconSpark size={22} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">Promo Performance</p>
              <p className="truncate text-[24px] font-semibold text-text sm:text-[28px]">{compactMoney(stats.promo)}</p>
            </div>
          </div>
        </div>
      </div>

      {selected ? (
        <Button variant="white" href={`/organizer/events/${selected.id}/analytics`} className="w-full sm:w-auto sm:self-start" icon={<IconAnalytics size={18} />}>
          View full analytics
        </Button>
      ) : (
        <p className="text-sm text-dim">Select an event above to open its full analytics.</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Marketing hub                                                       */
/* ------------------------------------------------------------------ */

type MarketingKey = "promo" | "links" | "sms" | "boost";

const MARKETING: { key: MarketingKey; title: string; caption: string; icon: ReactNode }[] = [
  { key: "promo", title: "Promo codes", caption: "Discount Campaigns", icon: <IconPromo size={22} /> },
  { key: "links", title: "Tracking links", caption: "Promotional Attribution", icon: <IconLink size={22} /> },
  { key: "sms", title: "SMS blast", caption: "Past Attendee Messaging", icon: <IconMail size={22} /> },
  { key: "boost", title: "Event boost", caption: "Paid Discovery Priority", icon: <IconFlash size={22} /> },
];

function MarketingHubTab({ events }: { events: EventItem[] }) {
  const toast = useToast();
  const router = useRouter();
  const [picker, setPicker] = useState<MarketingKey | null>(null);
  const live = events.filter((e) => e.status !== "draft");

  const open = (key: MarketingKey) => {
    if (key === "sms") return router.push("/organizer/marketing/sms");
    if (key === "boost") return router.push("/organizer/marketing/boost");
    if (!live.length) return toast("Publish an event first to manage its promo codes and links", "info");
    setPicker(key);
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {MARKETING.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={() => open(it.key)}
            className="flex h-[170px] flex-col justify-between rounded-[24px] bg-surface-2 p-4 text-left transition hover:bg-surface-3 sm:p-5"
          >
            <span className="grid h-12 w-12 place-items-center rounded-full bg-black text-white">{it.icon}</span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[17px] font-semibold text-text sm:text-[19px]">{it.title}</span>
              <span className="text-xs text-dim">{it.caption}</span>
            </span>
          </button>
        ))}
      </div>

      <Modal
        open={!!picker}
        onClose={() => setPicker(null)}
        title={picker === "promo" ? "Promo codes" : "Tracking links"}
      >
        <p className="mb-4 text-sm text-muted">
          Choose an event to manage its {picker === "promo" ? "promo codes" : "tracking links"}.
        </p>
        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {live.map((e) => (
            <Link
              key={e.id}
              href={`/organizer/events/${e.id}/${picker === "promo" ? "promo" : "tracking-links"}`}
              className="flex items-center gap-3 rounded-[18px] bg-surface px-3 py-3 transition hover:bg-surface-3"
            >
              <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] bg-surface-3">
                <Image src={e.cover} alt="" fill sizes="48px" className="object-cover" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">{e.title}</span>
              <IconChevronRight size={18} className="shrink-0 text-dim" />
            </Link>
          ))}
        </div>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

/** Organizer Home (Figma): Dashboard title + stat tiles, then Events / Organizations / Team / Analytics / Marketing Hub. */
export function OrganizerDashboard() {
  const router = useRouter();
  const toast = useToast();
  const hydrated = useNest((s) => s.hydrated);
  const allOrgs = useNest((s) => s.organizations);
  const myOrgs = useNest((s) => s.myOrgs);
  const activeOrgId = useNest((s) => s.activeOrgId);
  const setActiveOrg = useNest((s) => s.setActiveOrg);
  const setDraft = useNest((s) => s.setDraft);
  // marketing screens link back with ?tab=marketing (the shell only mounts this on the client)
  const [tab, setTab] = useState<Tab>(() => {
    const t = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
    return TABS.find((x) => x.value === t)?.value ?? "events";
  });

  // Door Managers only get the Scanner and the Guest list, never the host dashboard
  const manageable = useMemo(() => myOrgs.filter((o) => o.role === "owner" || o.role === "event_manager"), [myOrgs]);
  const orgId = manageable.some((o) => o.id === activeOrgId) ? activeOrgId! : manageable[0]?.id ?? null;
  const orgs = useMemo(() => allOrgs.filter((o) => isMyOrg(o) && manageable.some((m) => m.id === o.id)), [allOrgs, manageable]);

  const [eventsRes, setEventsRes] = useState<{ orgId: string; list: EventItem[] } | null>(null);
  const [dashRes, setDashRes] = useState<{ orgId: string; data: DashboardData | null } | null>(null);
  const events = eventsRes?.orgId === orgId ? eventsRes.list : [];
  const eventsLoading = !!orgId && eventsRes?.orgId !== orgId;
  const dash = dashRes?.orgId === orgId ? dashRes.data : null;

  useEffect(() => {
    if (orgId && orgId !== activeOrgId) setActiveOrg(orgId);
  }, [orgId, activeOrgId, setActiveOrg]);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    api.events
      .ofOrganization(orgId, { tab: "all", limit: 100 })
      .then((res) => {
        if (!alive) return;
        const list = res.data.map(eventFromApi);
        useNest.getState().upsertEvents(list);
        setEventsRes({ orgId, list });
      })
      .catch((e) => {
        if (!alive) return;
        setEventsRes({ orgId, list: [] });
        toast(errorMessage(e), "error");
      });
    api.organizations
      .dashboard(orgId)
      .then((raw) => alive && setDashRes({ orgId, data: parseDashboard(raw) }))
      .catch(() => alive && setDashRes({ orgId, data: null }));
    return () => {
      alive = false;
    };
  }, [orgId, toast]);

  const createEvent = () => {
    setDraft({ id: uid("draft"), step: 1 });
    router.push("/organizer/events/new/details");
  };

  if (hydrated && myOrgs.length > 0 && manageable.length === 0) {
    return (
      <EmptyState
        title="Door Manager access"
        sub="You can scan tickets and see the guest list for the events you were added to."
        action={
          <Button variant="primary" href="/organizer/events">
            My Events
          </Button>
        }
      />
    );
  }

  const switcher =
    manageable.length > 1 ? (
      <Select
        value={orgId ?? ""}
        onChange={(e) => setActiveOrg(e.target.value)}
        options={manageable.map((o) => ({ value: o.id, label: allOrgs.find((x) => x.id === o.id)?.name ?? "Organization" }))}
        aria-label="Organization"
      />
    ) : undefined;

  const tabs = (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="flex w-max gap-2.5">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTab(t.value)}
            className={cn(
              "h-10 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition",
              tab === t.value ? "bg-accent text-white" : "bg-surface text-text hover:bg-surface-3",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      <DashboardHeader events={events} dash={dash} tabs={tabs} switcher={switcher} />

      {tab === "events" &&
        (eventsLoading ? (
          <Spinner />
        ) : events.length === 0 ? (
          <EmptyState
            title="No events yet"
            sub="Create your first event and it will show up here."
            action={
              <Button variant="primary" onClick={createEvent}>
                Create Event
              </Button>
            }
          />
        ) : (
          <div className="flex flex-wrap justify-center gap-5 sm:justify-start">
            {events.map((e) => (
              <EventCard key={e.id} event={e} href={`/organizer/events/${e.id}`} />
            ))}
          </div>
        ))}

      {tab === "organizations" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {orgs.map((o) => (
            <OrganizationTile key={o.id} org={o} />
          ))}
          <CreateOrganizationTile />
        </div>
      )}

      {tab === "team" && <TeamTab orgs={orgs} />}
      {tab === "analytics" && (orgId ? <AnalyticsTab orgId={orgId} events={events} /> : <EmptyState title="No organization yet" sub="Create an organization to see its analytics." />)}
      {tab === "marketing" && <MarketingHubTab events={events} />}
    </div>
  );
}
