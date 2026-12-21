"use client";

/**
 * Guest-side event helpers shared by discovery, search, event details and profiles:
 * map API events into the store (keeping favorites in sync) and toggle a favorite on the API.
 */
import { api, type Dto } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";

/** EventDto[] → EventItem[], upserted into the store; `viewer.favorited` updates store.favorites when signed in. */
export function ingestEvents(list: Dto.EventDto[]): EventItem[] {
  const items = list.map(eventFromApi);
  const st = useNest.getState();
  st.upsertEvents(items);
  if (st.user && list.some((e) => e.viewer)) {
    const fav = new Set(st.favorites);
    for (const e of list) {
      if (!e.viewer) continue;
      if (e.viewer.favorited) fav.add(e.id);
      else fav.delete(e.id);
    }
    useNest.setState({ favorites: [...fav] });
  }
  return items;
}

/** POST/DELETE /events/:id/favorite with an optimistic store update; reverts and rethrows on failure. */
export async function toggleFavoriteApi(eventId: string) {
  const st = useNest.getState();
  const was = st.favorites.includes(eventId);
  st.toggleFavorite(eventId);
  st.updateEvent(eventId, { favorited: !was });
  try {
    const res = was ? await api.social.unfavorite(eventId) : await api.social.favorite(eventId);
    if (res.active === was) {
      // server state differs from the optimistic guess: follow the server
      useNest.getState().toggleFavorite(eventId);
      useNest.getState().updateEvent(eventId, { favorited: res.active });
    }
    return res.active;
  } catch (e) {
    useNest.getState().toggleFavorite(eventId);
    useNest.getState().updateEvent(eventId, { favorited: was });
    throw e;
  }
}

/** Label for an event category key from the taxonomy list ("club_night" → "Club Night"). */
export function categoryLabel(list: Dto.TaxonomyItemDto[] | undefined, key: string | undefined) {
  if (!key) return "";
  return list?.find((t) => t.key === key)?.label ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
