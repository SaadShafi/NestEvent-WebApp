"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { errorMessage } from "@/lib/api";
import { formatEventDate, money } from "@/lib/data";
import { categoryLabel, toggleFavoriteApi } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { IconCalendar, IconHeart } from "./icons";
import { AvatarGroup } from "./primitives";
import { useToast } from "./toast";

/** Generic guest faces next to the guest count (the list API doesn't return attendee avatars). */
const GUEST_FACES = ["/images/avatars/a1.png", "/images/avatars/a2.png", "/images/avatars/a3.png", "/images/avatars/a4.png"];

export function EventCard({
  event,
  href,
  className,
  compact,
}: {
  event: EventItem;
  href?: string;
  className?: string;
  compact?: boolean;
}) {
  const fav = useNest((s) => s.favorites.includes(event.id));
  const signedIn = useNest((s) => !!s.user);
  const categories = useNest((s) => s.taxonomy.event_category);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (!signedIn) return toast("Sign in to save events to your favorites", "info");
    if (busy) return;
    setBusy(true);
    try {
      await toggleFavoriteApi(event.id);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Link
      href={href ?? `/events/${event.id}`}
      className={cn(
        "group relative flex shrink-0 flex-col overflow-hidden rounded-[28px] bg-surface-2 transition hover:-translate-y-0.5",
        compact ? "w-[250px]" : "w-[320px]",
        className,
      )}
    >
      <div className={cn("relative", compact ? "h-[210px]" : "h-[240px]")}>
        <Image src={event.cover} alt="" fill sizes="400px" className="scale-125 object-cover blur-2xl opacity-70" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-surface-2/90" />
        <div className="absolute inset-x-0 top-4 flex justify-center">
          <span className={cn("relative overflow-hidden rounded-[10px] shadow-2xl", compact ? "h-[170px] w-[125px]" : "h-[200px] w-[150px]")}>
            <Image src={event.cover} alt={event.title} fill sizes="200px" className="object-cover" />
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            void toggle();
          }}
          className={cn(
            "absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-white/30 bg-black/30 backdrop-blur transition",
            fav ? "text-accent" : "text-white hover:text-accent",
          )}
          aria-label="Favorite"
        >
          <IconHeart size={18} filled={fav} />
        </button>
        <span className="absolute bottom-3 left-4 rounded-full bg-black/60 px-3 py-1 text-xs text-text backdrop-blur">{categoryLabel(categories, event.category)}</span>
      </div>
      <div className="flex flex-col gap-2 px-4 pb-4 pt-1">
        <div className="flex items-center gap-2">
          <AvatarGroup srcs={event.guests > 0 ? GUEST_FACES.slice(0, Math.min(4, event.guests)) : []} size={26} />
          <span className="text-xs text-muted">{event.guests} + Guests</span>
        </div>
        <p className={cn("line-clamp-1 font-medium text-text", compact ? "text-[15px]" : "text-[17px]")}>{event.title}</p>
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-xs text-muted">
            <IconCalendar size={16} />
            {formatEventDate(event)}
          </span>
          <span className="text-[17px] font-semibold text-text">{event.attendance === "rsvp" && !event.price ? "Free" : money(event.price)}</span>
        </div>
      </div>
    </Link>
  );
}
