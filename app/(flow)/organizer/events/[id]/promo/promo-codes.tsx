"use client";

import Link from "next/link";
import { api, errorMessage } from "@/lib/api";
import { promoFromApi } from "@/lib/api/mappers";
import type { PromoCodeDto } from "@/lib/api/types";
import { promoLabel, PROMO_STATE_LABEL } from "@/lib/marketing";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconChevronRight, IconPlus, IconPromo } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { usePaged } from "../_lib/event-ops";
import { LoadMore, LoadState, OpsPage, OpsTitle, StatusPill } from "../_lib/ops-ui";
import { EventMiniCard, promoStateOf, promoUses } from "../_lib/marketing-ui";

/** Promo codes of one event: list → Promo Code Detail, + Create Promo Code. */
export function PromoCodes({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event) => <List event={event} />}</OpsPage>;
}

function List({ event }: { event: EventItem }) {
  const toast = useToast();
  // GET /organizations/:orgId/promo-codes?eventId=…
  const list = usePaged<PromoCodeDto>(`${event.organizationId}:${event.id}`, (page) =>
    api.promoCodes.list(event.organizationId, { eventId: event.id, page, limit: 50 }),
  );
  const promos = list.items.map((p) => promoFromApi(p, event.timezone));
  const base = `/organizer/events/${event.id}/promo`;
  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Promo Codes</OpsTitle>
      <EventMiniCard event={event} />
      <Button size="lg" block href={`${base}/new`} icon={<IconPlus size={18} />}>
        Create Promo Code
      </Button>
      {list.loading || (list.error && !promos.length) ? (
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} />
      ) : promos.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No promo codes yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {promos.map((p) => {
            const state = promoStateOf(p);
            return (
              <li key={p.id}>
                <Link href={`${base}/${p.id}`} className="flex items-center gap-4 rounded-[24px] bg-surface-2 px-5 py-4 transition hover:bg-surface-3/40">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
                    <IconPromo size={22} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-mono text-[17px] font-semibold tracking-wide text-text">{p.code}</span>
                    <span className="text-sm text-dim">
                      {promoLabel(p)} · {promoUses(p)}
                    </span>
                  </span>
                  <StatusPill label={PROMO_STATE_LABEL[state]} tone={state === "active" ? "success" : state === "paused" || state === "scheduled" ? "primary" : "neutral"} />
                  <IconChevronRight size={20} className="shrink-0 text-text" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <LoadMore show={list.hasMore && !list.loading} loading={list.loadingMore} onClick={() => list.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
    </div>
  );
}
