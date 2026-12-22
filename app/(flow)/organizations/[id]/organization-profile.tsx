"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { orgFromApi } from "@/lib/api/mappers";
import { socialsFromApi } from "@/lib/socials";
import { loadTaxonomy } from "@/lib/api/session";
import { compact } from "@/lib/data";
import { categoryLabel, ingestEvents } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import { ingestPosts } from "@/app/(app)/social/_components/social-api";
import type { EventItem } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { ProfileView, type ProfileData } from "../_components/profile-view";

type Load =
  | { id: string; status: "ok"; org: Dto.OrganizationDto; summary: Dto.RatingSummaryDto | null; events: EventItem[]; posts: Dto.PostDto[]; postsTotal: number | null }
  | { id: string; status: "error"; notFound: boolean; message: string };

/** Public organization profile: GET /organizations/:id, its published events, rating summary, follow / message. */
export function OrganizationProfile({ id }: { id: string }) {
  const [load, setLoad] = useState<Load | null>(null);
  const [follow, setFollow] = useState<{ id: string; following: boolean; followers: number } | null>(null);
  const orgCats = useNest((s) => s.taxonomy.org_category);
  const orgTypes = useNest((s) => s.taxonomy.org_type);

  useEffect(() => {
    let live = true;
    void loadTaxonomy("org_category");
    void loadTaxonomy("org_type");
    Promise.all([
      api.organizations.get(id),
      api.reviews.orgSummary(id).catch(() => null),
      api.events.list({ organizationId: id, sort: "soon", limit: 50 }).catch(() => ({ data: [] as Dto.EventDto[] })),
      // S2: posts published as this organization
      api.social.orgPosts(id, { page: 1, limit: 60 }).catch(() => null),
    ])
      .then(([org, summary, list, posts]) => {
        if (!live) return;
        useNest.getState().upsertOrganizations([orgFromApi(org)]);
        if (posts) ingestPosts(posts.data);
        setLoad({
          id,
          status: "ok",
          org,
          summary,
          events: ingestEvents(list.data),
          posts: posts?.data ?? [],
          postsTotal: posts ? posts.pagination?.total ?? posts.data.length : null,
        });
        setFollow({ id, following: !!org.following, followers: org.stats?.followers ?? 0 });
      })
      .catch((e) => {
        if (!live) return;
        const notFound = isApiError(e) && (e.code === "ORGANIZATION_NOT_FOUND" || e.code === "NOT_FOUND" || e.status === 404);
        setLoad({ id, status: "error", notFound, message: errorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [id]);

  const view = load && load.id === id ? load : null;
  const followState = follow && follow.id === id ? follow : null;

  const profile = useMemo<ProfileData | null>(() => {
    if (!view || view.status !== "ok") return null;
    const o = view.org;
    const loc = o.location?.city
      ? [o.location.city, o.location.country].filter(Boolean).join(", ")
      : o.location?.address;
    const postTiles = view.posts.flatMap((p) => {
      const m = p.media[0];
      if (!m) return [];
      const video = m.type === "video";
      return [{ src: video ? m.thumbnailUrl || m.url : m.url, video: video && !m.thumbnailUrl, postId: p.id }];
    });
    // no posts yet: fall back to the images of the organization's events
    const gallery = postTiles.length
      ? postTiles
      : view.events.flatMap((e) => [e.cover, ...(e.gallery ?? [])].filter(Boolean).map((src) => ({ src, eventId: e.id })));
    return {
      id: o.id,
      name: o.name,
      avatar: o.logo,
      cover: o.cover ?? view.events[0]?.cover,
      verified: o.verified,
      title: o.categories[0] ? categoryLabel(orgCats, o.categories[0]) : categoryLabel(orgTypes, o.type),
      location: loc || undefined,
      rating: view.summary?.avg ?? o.rating?.avg ?? undefined,
      bio: o.description,
      stats: {
        posts: view.postsTotal || (o.stats?.events ?? view.events.length),
        followers: compact(followState?.followers ?? o.stats?.followers ?? 0),
        followings: 0,
      },
      gallery,
      social: socialsFromApi(o.socials),
      messageUserId: o.ownerId,
    };
  }, [view, followState, orgCats, orgTypes]);

  if (!view) {
    return (
      <FlowPage title="Details" backHref="/search" width="md">
        <div className="grid min-h-[40vh] place-items-center">
          <Spinner />
        </div>
      </FlowPage>
    );
  }

  if (view.status === "error" || !profile) {
    const notFound = view.status === "error" && view.notFound;
    return (
      <FlowPage title="Details" backHref="/search" width="md">
        <EmptyState
          title={notFound ? "Organization not found" : "Couldn't load this organization"}
          sub={!notFound && view.status === "error" ? view.message : undefined}
          action={<Button href="/search">Back to Search</Button>}
        />
      </FlowPage>
    );
  }

  const toggleFollow = async () => {
    const r = followState?.following ? await api.social.unfollowOrg(id) : await api.social.followOrg(id);
    const following = r.state !== "none";
    setFollow((cur) => ({ id, following, followers: typeof r.followers === "number" ? r.followers : Math.max(0, (cur?.followers ?? 0) + (following ? 1 : -1)) }));
    return following;
  };

  return (
    <ProfileView
      profile={profile}
      events={view.events}
      following={!!followState?.following}
      onToggleFollow={toggleFollow}
      backTitle="Details"
      backHref="/search"
    />
  );
}
