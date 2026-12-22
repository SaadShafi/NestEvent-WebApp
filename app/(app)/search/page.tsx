"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, errorMessage, toCents, type Dto, type EventListQuery } from "@/lib/api";
import { orgFromApi } from "@/lib/api/mappers";
import { loadTaxonomy } from "@/lib/api/session";
import { categoryLabel, ingestEvents } from "@/lib/event-sync";
import { distanceKm } from "@/lib/geo";
import { useNest } from "@/lib/store";
import type { EventItem, Organization, Person } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EventCard } from "@/components/ui/event-card";
import { Chip } from "@/components/ui/form";
import { IconArrowLeft, IconHeart, IconSearch, IconSettingsSliders, IconStar } from "@/components/ui/icons";
import { Avatar, Badge, EmptyState, PageTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

type Tab = "events" | "organizations" | "users" | "tonight";
const TABS: { value: Tab; label: string }[] = [
  { value: "events", label: "Events" },
  { value: "organizations", label: "Organizations" },
  { value: "users", label: "Users" },
  { value: "tonight", label: "Tonight" },
];

export default function SearchPage() {
  return (
    <Suspense fallback={<PageTitle>Search</PageTitle>}>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const params = useSearchParams();
  const router = useRouter();
  const events = useNest((s) => s.events);

  const qParam = params.get("q") ?? "";
  const catParam = (params.get("category") ?? "").toLowerCase();
  const date = params.get("date") ?? "";
  const min = Number(params.get("min") ?? "");
  const max = Number(params.get("max") ?? "");
  const dist = Number(params.get("dist") ?? "");
  const dmin = Number(params.get("dmin") ?? 0) || 0;
  const lat = Number(params.get("lat") ?? "");
  const lng = Number(params.get("lng") ?? "");
  const loc = (params.get("loc") ?? "").trim();
  const hasPrice = params.has("min") && params.has("max") && !Number.isNaN(min) && !Number.isNaN(max);
  const hasDist = params.has("dist") && !Number.isNaN(dist) && !Number.isNaN(lat) && !Number.isNaN(lng) && params.has("lat");
  const filtered = hasPrice || !!date || hasDist || !!loc;
  // "Filter Result" is a mode of Search, reached from the Filter screen's Apply button.
  const resultsMode = params.get("results") === "1";

  const [q, setQ] = useState(qParam);
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.value === catParam) ? (catParam as Tab) : "events"));
  // re-sync local state when the URL changes (derive-during-render pattern)
  const [prevQ, setPrevQ] = useState(qParam);
  if (prevQ !== qParam) {
    setPrevQ(qParam);
    setQ(qParam);
  }
  const [prevCat, setPrevCat] = useState(catParam);
  if (prevCat !== catParam) {
    setPrevCat(catParam);
    if (TABS.some((t) => t.value === catParam)) setTab(catParam as Tab);
  }

  // live search while typing (debounced); Enter / the URL `q` apply immediately
  const [needle, setNeedle] = useState(qParam.trim());
  useEffect(() => {
    const t = setTimeout(() => setNeedle(q.trim()), q.trim() === qParam.trim() ? 0 : 350);
    return () => clearTimeout(t);
  }, [q, qParam]);

  // Filter-screen values in the URL narrow the event list (also on plain Search, where the filter button shows a ring).
  const filters: EventListQuery = {};
  if (filtered) {
    if (hasPrice) {
      filters.priceMin = toCents(min);
      filters.priceMax = toCents(max);
    }
    if (date) filters.date = date;
    if (hasDist && dist > 0) {
      filters.lat = lat;
      filters.lng = lng;
      filters.radiusKm = Math.min(500, dist);
    } else if (loc) filters.city = loc.split(",")[0].trim();
  }
  const reqKey = JSON.stringify({ tab, needle, filters, dmin: hasDist ? dmin : 0 });
  const results = useSearchResults(reqKey);
  const loading = results === null;
  const eventsShown = results?.events ?? [];
  const tonight = results?.events ?? [];
  const orgResults = results?.orgs ?? [];
  const userResults = results?.users ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(params.toString());
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    router.replace(`/search?${next.toString()}`);
  };

  const clearFilters = () => router.replace(qParam ? `/search?q=${encodeURIComponent(qParam)}` : "/search");

  if (resultsMode) {
    const summary = [
      loc,
      date ? new Date(`${date}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "",
      hasPrice ? `$${min}–$${max}` : "",
      params.has("dist") ? `${params.get("dmin") ?? 0}–${dist} km` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const editParams = new URLSearchParams(params.toString());
    editParams.delete("results");
    const label = TABS.find((t) => t.value === tab)?.label ?? "Events";
    return (
      <div className="flex flex-col gap-7">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={clearFilters}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-text transition hover:bg-surface-3"
            aria-label="Back to search"
          >
            <IconArrowLeft size={18} />
          </button>
          <PageTitle>Filter Result</PageTitle>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-text">{label}</p>
            {summary && <p className="truncate text-xs text-muted">{summary}</p>}
          </div>
          <Link
            href={`/search/filter?${editParams.toString()}`}
            className="inline-flex h-10 items-center rounded-full bg-surface px-5 text-sm font-semibold text-text transition hover:bg-surface-3"
          >
            Edit
          </Link>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex h-10 items-center rounded-full border border-white/70 px-5 text-sm font-semibold text-text transition hover:bg-white/5"
          >
            Clear
          </button>
        </div>

        {loading ? (
          <Loading />
        ) : tab === "organizations" ? (
          <OrgResults list={orgResults} events={events} />
        ) : tab === "users" ? (
          <UserResults list={userResults} />
        ) : (
          <ResultsGrid list={eventsShown} empty="No events match your filters" sub="Try widening the price range or picking another date." />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-7">
      <PageTitle>Search</PageTitle>

      {/* Figma: ~930×72 field + 72px round filter button (scaled down on phones) */}
      <div className="flex w-full max-w-[1024px] items-center gap-3 md:gap-4">
        <form onSubmit={submit} className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface px-5 md:h-[72px] md:gap-4 md:px-7">
          <IconSearch size={28} className="h-6 w-6 shrink-0 text-text md:h-7 md:w-7" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by Name, Date"
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-text placeholder:text-muted md:text-[20px]"
            aria-label="Search"
          />
        </form>
        <Link
          href="/search/filter"
          className={cn(
            "grid h-14 w-14 shrink-0 place-items-center rounded-full bg-surface text-text transition hover:bg-surface-3 md:h-[72px] md:w-[72px]",
            filtered && "ring-2 ring-accent",
          )}
          aria-label="Filter"
          title="Filter"
        >
          <IconSettingsSliders size={28} className="h-6 w-6 md:h-7 md:w-7" />
        </Link>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-text">Quick filters</p>
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <Chip key={t.value} size="sm" active={tab === t.value} onClick={() => setTab(t.value)}>
              {t.label}
            </Chip>
          ))}
          {filtered && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-2 text-xs text-accent hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {loading && <Loading />}
      {!loading && tab === "events" && (
        <ResultsGrid list={eventsShown} empty="No events match your search." />
      )}
      {!loading && tab === "tonight" && <ResultsGrid list={tonight} empty="Nothing happening tonight." />}
      {!loading && tab === "organizations" && <OrgResults list={orgResults} events={events} />}
      {!loading && tab === "users" && <UserResults list={userResults} />}
    </div>
  );
}

type OrgResult = Organization & { following?: boolean };
interface Results {
  key: string;
  events: EventItem[];
  orgs: OrgResult[];
  users: Person[];
}

const personFromApi = (u: Dto.PublicUserDto): Person => ({
  id: u.id,
  name: u.displayName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "Nest user",
  avatar: u.avatar ?? "",
  title: u.title,
  verified: u.verified,
});

/** Runs the search described by `reqKey` (JSON of tab, keyword and API filters); null while loading. */
function useSearchResults(reqKey: string): Results | null {
  const toast = useToast();
  const [res, setRes] = useState<Results | null>(null);
  useEffect(() => {
    let live = true;
    const { tab, needle, filters, dmin } = JSON.parse(reqKey) as { tab: Tab; needle: string; filters: EventListQuery; dmin: number };
    const empty = { key: reqKey, events: [], orgs: [], users: [] };
    const run = async (): Promise<Results> => {
      // H1 typed search endpoints: GET /discovery/search/organizations | users | events
      if (tab === "organizations") {
        const r = await api.discovery.searchOrganizations({ q: needle || undefined, limit: 50 });
        const orgs = r.data.map((o) => ({ ...orgFromApi(o), following: o.following }));
        useNest.getState().upsertOrganizations(orgs);
        return { ...empty, orgs };
      }
      if (tab === "users") {
        const r = await api.discovery.searchUsers({ q: needle || undefined, limit: 50 });
        return { ...empty, users: r.data.map(personFromApi) };
      }
      const hasFilters = Object.keys(filters).length > 0;
      let r: { data: Dto.EventDto[] };
      if (tab === "tonight" && !needle && !hasFilters) r = await api.discovery.tonight({ limit: 50 });
      else if (tab === "events" && needle && !hasFilters) r = await api.discovery.searchEvents({ q: needle, limit: 50 });
      // filters (price, date, radius, city) and keyword-within-tonight go through the full event list query
      else r = await api.events.list({ ...filters, q: needle || undefined, tonight: tab === "tonight" || undefined, sort: "soon", limit: 50 });
      let list = ingestEvents(r.data);
      // the API filters by max radius only; the Filter screen's minimum distance is applied here
      if (dmin > 0 && filters.lat != null && filters.lng != null) {
        const from = { lat: filters.lat, lng: filters.lng };
        list = list.filter((e) => e.location.lat == null || e.location.lng == null || distanceKm(from, { lat: e.location.lat, lng: e.location.lng }) >= dmin);
      }
      return { ...empty, events: list };
    };
    run()
      .then((r) => live && setRes(r))
      .catch((e) => {
        if (!live) return;
        toast(errorMessage(e), "error");
        setRes(empty);
      });
    return () => {
      live = false;
    };
  }, [reqKey, toast]);
  return res && res.key === reqKey ? res : null;
}

function Loading() {
  return (
    <div className="grid place-items-center py-16">
      <Spinner />
    </div>
  );
}

function OrgResults({ list, events }: { list: OrgResult[]; events: EventItem[] }) {
  if (!list.length) return <EmptyState title="No organizations found" sub="Try a different name." />;
  return (
    <div className="flex flex-wrap gap-5">
      {list.map((o) => (
        <OrgCard key={o.id} org={o} events={events} />
      ))}
    </div>
  );
}

function UserResults({ list }: { list: Person[] }) {
  if (!list.length) return <EmptyState title="No people found" sub="Try a different name." />;
  return (
    <ul className="flex max-w-[520px] flex-col gap-2">
      {list.map((p) => (
        <li key={p.id} className="flex items-center gap-4 rounded-[20px] px-2 py-2 transition hover:bg-surface">
          <Link href={`/users/${p.id}`} className="flex min-w-0 flex-1 items-center gap-4">
            <Avatar src={p.avatar} size={44} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-semibold text-text">{p.name}</span>
              <span className="text-[11px] font-medium text-accent">{p.title ?? "People"}</span>
            </span>
          </Link>
          <Link href={`/users/${p.id}`} className="shrink-0 rounded-full bg-surface px-4 py-2 text-[11px] font-semibold text-text transition hover:bg-surface-3">
            View Profile
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ResultsGrid({ list, empty, sub = "Adjust your search or filters to see more results." }: { list: EventItem[]; empty: string; sub?: string }) {
  if (!list.length) return <EmptyState title={empty} sub={sub} />;
  return (
    <div className="flex flex-wrap gap-6">
      {list.map((e) => (
        <EventCard key={e.id} event={e} />
      ))}
    </div>
  );
}

function OrgCard({ org, events }: { org: OrgResult; events: EventItem[] }) {
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const eventCats = useNest((s) => s.taxonomy.event_category);
  const orgCats = useNest((s) => s.taxonomy.org_category);
  const orgTypes = useNest((s) => s.taxonomy.org_type);
  // the heart follows / unfollows the organization
  const [fav, setFav] = useState(!!org.following);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadTaxonomy("org_category");
    void loadTaxonomy("org_type");
  }, []);
  const toggle = async () => {
    if (!signedIn) return toast("Sign in to follow organizations", "info");
    if (busy) return;
    setBusy(true);
    setFav(!fav);
    try {
      const r = fav ? await api.social.unfollowOrg(org.id) : await api.social.followOrg(org.id);
      setFav(r.state !== "none");
    } catch (e) {
      setFav(fav);
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const evCat = events.find((e) => e.organizationId === org.id)?.category;
  const typeLabel = categoryLabel(orgTypes, org.type);
  const catLabel = org.categories[0] ? categoryLabel(orgCats, org.categories[0]) : typeLabel;
  const tag = evCat ? categoryLabel(eventCats, evCat) : catLabel;
  return (
    <Link href={`/organizations/${org.id}`} className="group flex w-[250px] flex-col overflow-hidden rounded-[20px] bg-surface-2 transition hover:-translate-y-0.5">
      <div className="relative h-[110px] w-full">
        <Image src={org.cover ?? "/images/posters/crowd.jpg"} alt="" fill sizes="250px" className="object-cover" />
        <span className="absolute left-2.5 top-2.5 rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-white">{tag}</span>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            void toggle();
          }}
          className={cn(
            "absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full border border-white/30 bg-black/30 backdrop-blur transition",
            fav ? "text-accent" : "text-white hover:text-accent",
          )}
          aria-label="Favorite"
        >
          <IconHeart size={15} filled={fav} />
        </button>
      </div>
      <div className="flex flex-col gap-1 px-3 pb-3 pt-3">
        <p className="text-[15px] font-semibold text-text">{org.name}{org.type.toLowerCase() === "promoter" ? "" : " Organizer"}</p>
        <p className="text-[10px] text-muted">
          {catLabel} · {org.followers ?? "0"} followers
        </p>
        <div className="mt-1 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Avatar src={org.logo} size={24} />
            <span className="flex flex-col">
              <span className="text-[12px] font-semibold text-text">{org.name}</span>
              <span className="inline-flex items-center gap-1 text-[9px] text-muted">
                <IconStar size={10} className="text-accent" />
                <b className="text-text">{(org.rating ?? 0).toFixed(1)}</b> ({org.ratingCount ?? "0"})
              </span>
            </span>
          </span>
          {org.verified && (
            <Badge color="green" className="h-5 px-2 text-[9px]">
              Verified
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}
