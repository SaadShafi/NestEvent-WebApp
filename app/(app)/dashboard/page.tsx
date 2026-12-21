"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { orgFromApi } from "@/lib/api/mappers";
import { loadTaxonomy } from "@/lib/api/session";
import { categoryLabel, ingestEvents } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import type { EventItem, Organization } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Chip } from "@/components/ui/form";
import { EmptyState, PageTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconPin } from "@/components/ui/icons";
import { OrganizerDashboard } from "./_components/organizer-dashboard";

export default function DashboardPage() {
  const role = useNest((s) => s.role);
  const signedIn = useNest((s) => !!s.user);
  // visitors browsing without an account always get the guest Home (Figma "Anonymous Browse")
  return role === "organizer" && signedIn ? <OrganizerDashboard /> : <GuestDashboard />;
}

/** One page of the Explore list: `more` holds how to fetch the next page (feed cursor or /events page). */
interface ExplorePage {
  key: string;
  items: EventItem[];
  more: { cursor?: string; page?: number } | null;
}

const PAGE = 20;

/** Featured events first, then the signed-in "For You" feed (cursor) or the public upcoming list. */
async function fetchExplore(cat: string, signedIn: boolean, more?: ExplorePage["more"]): Promise<Omit<ExplorePage, "key">> {
  if (cat === "All" && signedIn) {
    const [featured, feed] = await Promise.all([
      more ? Promise.resolve(null) : api.discovery.featured({ limit: 10 }).catch(() => null),
      api.discovery.feed({ limit: PAGE, cursor: more?.cursor }),
    ]);
    const items = ingestEvents([...(featured?.data ?? []), ...feed.data]);
    const next = feed.pagination.nextCursor;
    return { items, more: next ? { cursor: next } : null };
  }
  const page = more?.page ?? 1;
  const [featured, list] = await Promise.all([
    cat === "All" && page === 1 ? api.discovery.featured({ limit: 10 }).catch(() => null) : Promise.resolve(null),
    api.events.list({ category: cat === "All" ? undefined : cat, sort: "soon", page, limit: PAGE }),
  ]);
  const items = ingestEvents([...(featured?.data ?? []), ...list.data]);
  const pages = list.pagination.totalPages ?? 1;
  return { items, more: page < pages ? { page: page + 1 } : null };
}

const dedupe = (list: EventItem[]) => {
  const seen = new Set<string>();
  return list.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
};

function GuestDashboard() {
  const toast = useToast();
  const currentLocation = useNest((s) => s.currentLocation);
  const signedIn = useNest((s) => !!s.user);
  const taxonomy = useNest((s) => s.taxonomy.event_category);
  const [cat, setCat] = useState("All");
  const [organizers, setOrganizers] = useState<Organization[] | null>(null);
  const [counts, setCounts] = useState<{ key: string; label?: string; count: number }[]>([]);
  const [explore, setExplore] = useState<ExplorePage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    void loadTaxonomy("event_category");
    api.discovery
      .topOrganizers()
      .then((list) => {
        const orgs = list.map((o) => orgFromApi(o));
        useNest.getState().upsertOrganizations(orgs);
        setOrganizers(orgs);
      })
      .catch(() => setOrganizers([]));
    api.events
      .categories()
      .then(setCounts)
      .catch(() => setCounts([]));
  }, []);

  const exploreKey = `${cat}|${signedIn ? 1 : 0}`;
  useEffect(() => {
    let live = true;
    const [c, s] = exploreKey.split("|");
    fetchExplore(c, s === "1")
      .then((r) => live && setExplore({ key: exploreKey, ...r, items: dedupe(r.items) }))
      .catch((e) => {
        if (!live) return;
        toast(errorMessage(e), "error");
        setExplore({ key: exploreKey, items: [], more: null });
      });
    return () => {
      live = false;
    };
  }, [exploreKey, toast]);

  const loadMore = async () => {
    if (!explore?.more || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetchExplore(cat, signedIn, explore.more);
      setExplore((cur) => (cur && cur.key === exploreKey ? { ...cur, items: dedupe([...cur.items, ...r.items]), more: r.more } : cur));
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const categories = useMemo(() => {
    const byKey = new Map(counts.filter((c) => c.count > 0).map((c) => [c.key, c]));
    // keep the CMS order (taxonomy sortOrder), then any category the list doesn't know
    const ordered = [...(taxonomy ?? []).map((t) => t.key).filter((k) => byKey.has(k)), ...[...byKey.keys()].filter((k) => !taxonomy?.some((t) => t.key === k))];
    return ordered.map((k) => ({ key: k, name: byKey.get(k)?.label ?? categoryLabel(taxonomy, k), count: byKey.get(k)?.count ?? 0 }));
  }, [counts, taxonomy]);

  const loading = !explore || explore.key !== exploreKey;
  const shown = loading ? [] : explore.items;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Dashboard</PageTitle>
        {currentLocation && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-4 py-2 text-xs text-muted">
            <IconPin size={14} className="text-accent" />
            {currentLocation}
          </span>
        )}
      </div>

      {/* Top organizers */}
      {(organizers === null || organizers.length > 0) && (
        <section className="flex flex-col gap-5">
          <h2 className="text-[20px] font-semibold text-text">Top Organizer Event</h2>
          {organizers === null ? (
            <Spinner />
          ) : (
            <div className="-mx-1 flex gap-7 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]">
              {organizers.map((o) => (
                <Link key={o.id} href={`/organizations/${o.id}`} className="group flex w-[100px] shrink-0 flex-col items-center gap-3">
                  <span className="relative grid h-[90px] w-[90px] place-items-center rounded-full bg-white ring-[3px] ring-[#4a1a1a] ring-offset-[3px] ring-offset-bg transition group-hover:ring-accent">
                    <span className="relative h-[54px] w-[54px]">
                      <Image src={o.logo || "/images/orgs/nest.png"} alt={o.name} fill sizes="54px" className="object-contain" />
                    </span>
                  </span>
                  <span className="line-clamp-1 text-center text-[15px] text-text">{o.name}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Explore */}
      <section className="flex flex-col gap-5">
        <h2 className="text-[20px] font-semibold text-text">Explore Event</h2>
        <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">
          <Chip size="lg" active={cat === "All"} onClick={() => setCat("All")}>
            All
          </Chip>
          {categories.map((c) => (
            <Chip key={c.key} size="lg" active={cat === c.key} onClick={() => setCat(c.key)}>
              {c.name} <span className={cat === c.key ? "text-white/80" : "text-dim"}>({c.count})</span>
            </Chip>
          ))}
        </div>
        {loading ? (
          <div className="grid place-items-center py-16">
            <Spinner />
          </div>
        ) : shown.length ? (
          <>
            <div className="flex flex-wrap gap-6">
              {shown.map((e) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
            {explore.more && (
              <Button variant="ghost" className="self-center" loading={loadingMore} disabled={loadingMore} onClick={loadMore}>
                Load More
              </Button>
            )}
          </>
        ) : (
          <EmptyState
            title={cat === "All" ? "No events yet" : "No events in this category yet"}
            sub={cat === "All" ? "New events will show up here as soon as organizers publish them." : "Try another category or check back soon."}
          />
        )}
      </section>
    </div>
  );
}
