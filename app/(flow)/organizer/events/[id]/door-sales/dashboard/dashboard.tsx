"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { SalesBucketDto, SalesSummaryDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconChevronDown, IconPlus } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { stamp, ticketLabel, useEventOrders, useLoad } from "../../_lib/event-ops";
import { IconScan, LoadMore, LoadState, OpsPage, OpsTitle, StatusPill } from "../../_lib/ops-ui";
import { doorSettings, StatTile } from "../_shared";

/** Figma "Door Sales Dashboard": Online Sold / Door Sales / Total Sold + Sell Ticket, Ticket Scanner, View Door Sales. */
export function DoorSalesDashboard({ id }: { id: string }) {
  // members with canSellAtDoor may sell; the server answers DOOR_SALES_NOT_ALLOWED otherwise
  return <OpsPage id={id} width="lg" doorManager>{(event) => <Dashboard event={event} />}</OpsPage>;
}

const EMPTY: SalesBucketDto = { orders: 0, tickets: 0, gross: 0, refunded: 0 };

/** Door bucket: the API returns cash / card (and maybe total) sub-buckets. */
function doorBucket(s: SalesSummaryDto) {
  const cash = s.door.cash ?? EMPTY;
  const card = s.door.card ?? EMPTY;
  const total =
    s.door.total ??
    (s.door.tickets != null
      ? { orders: s.door.orders ?? 0, tickets: s.door.tickets, gross: s.door.gross ?? 0, refunded: s.door.refunded ?? 0 }
      : { orders: cash.orders + card.orders, tickets: cash.tickets + card.tickets, gross: cash.gross + card.gross, refunded: cash.refunded + card.refunded });
  return { cash, card, total };
}

function Dashboard({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const [showSales, setShowSales] = useState(false);
  const enabled = doorSettings(event).enabled;

  useEffect(() => {
    if (!enabled) router.replace(`/organizer/events/${event.id}/door-sales`);
  }, [enabled, event.id, router]);

  // GET /events/:id/sales-summary
  const summary = useLoad<SalesSummaryDto>(event.id, () => api.doorSales.summary(event.id));
  // GET /organizations/:orgId/orders?eventId=…&source=door (only once the list is opened)
  const door = useEventOrders(showSales ? event : undefined, { source: "door" });

  const s = summary.data;
  const d = s ? doorBucket(s) : null;
  const online = s?.online.tickets ?? 0;
  const doorCount = d?.total.tickets ?? 0;
  const total = s?.total.tickets ?? online + doorCount;

  return (
    <div className="flex flex-col gap-8">
      <OpsTitle event={event}>
        Door Sales
        <br />
        Dashboard
      </OpsTitle>

      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-semibold text-text">Sales Overview</h2>
        {summary.loading || (!s && summary.error) ? (
          <LoadState loading={summary.loading} error={summary.error} onRetry={summary.reload} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatTile label="Online Sold" value={online} />
              <StatTile label="Door Sales" value={doorCount} />
              <StatTile label="Total Sold" value={total} accent />
            </div>
            <p className="text-sm text-muted">
              Door revenue: {money(fromCents(d?.total.gross))} · Cash {money(fromCents(d?.cash.gross))} · Card {money(fromCents(d?.card.gross))}
              {s && (s.rsvp.tickets > 0 || s.complimentary.tickets > 0) && (
                <>
                  {" "}
                  · RSVP {s.rsvp.tickets} · Complimentary {s.complimentary.tickets}
                </>
              )}
            </p>
          </>
        )}
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button size="lg" href={`/organizer/events/${event.id}/door-sales/sell`} icon={<IconPlus size={18} />}>
          Sell Ticket
        </Button>
        <Button size="lg" variant="white" href={`/organizer/events/${event.id}/scan`} icon={<IconScan size={20} />}>
          Ticket Scanner
        </Button>
        <Button size="lg" variant="outline" onClick={() => setShowSales((v) => !v)} icon={<IconChevronDown size={18} className={showSales ? "rotate-180" : undefined} />}>
          View Door Sales
        </Button>
      </div>

      {showSales &&
        (door.loading || (door.error && !door.orders.length) ? (
          <LoadState loading={door.loading} error={door.error} onRetry={door.reload} />
        ) : door.orders.length === 0 ? (
          <EmptyState title="No door sales yet" sub="Tickets you sell at the venue will show up here." />
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {door.orders.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[16px] font-semibold text-text">{ticketLabel(o)}</span>
                    <span className="text-sm text-dim">
                      {o.number} · {stamp(o.createdAt)}
                    </span>
                  </div>
                  <StatusPill label={o.raw.door?.tender === "card" ? "Card" : "Cash"} tone="primary" />
                  <span className="text-[16px] font-semibold text-text">{money(o.total)}</span>
                  <Button size="sm" variant="ghost" href={`/organizer/events/${event.id}/door-sales/issued?order=${o.id}`}>
                    View
                  </Button>
                </li>
              ))}
            </ul>
            <LoadMore show={door.hasMore} loading={door.loadingMore} onClick={() => door.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
          </>
        ))}
    </div>
  );
}
