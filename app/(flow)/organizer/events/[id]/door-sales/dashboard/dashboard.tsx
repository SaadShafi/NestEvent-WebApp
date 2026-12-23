"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { DoorSaleOrderDto, SalesBucketDto, SalesSummaryDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { eventRole } from "@/lib/team-role";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconChevronDown, IconPlus, IconSearch } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { stamp, useLoad, usePaged } from "../../_lib/event-ops";
import { IconScan, LoadMore, LoadState, OpsPage, OpsTitle, StatusPill, UnderlineTabs } from "../../_lib/ops-ui";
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

type Tender = "all" | "cash" | "card";
const TENDER_TABS: { value: Tender; label: string }[] = [
  { value: "all", label: "All" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
];

/** "VIP × 2, General" from the sale lines. */
const saleLabel = (o: DoorSaleOrderDto) =>
  (o.lines ?? []).map((l) => (l.qty > 1 ? `${l.name} × ${l.qty}` : l.name)).join(", ") || `${o.ticketCount} ticket${o.ticketCount === 1 ? "" : "s"}`;

function Dashboard({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const [showSales, setShowSales] = useState(false);
  const [tender, setTender] = useState<Tender>("all");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const enabled = doorSettings(event).enabled;
  // Door Managers may sell and see door sales, but the sales summary and host order detail are owner / Event Manager only
  const manager = eventRole(event) !== "Door Manager";

  useEffect(() => {
    if (!enabled) router.replace(`/organizer/events/${event.id}/door-sales`);
  }, [enabled, event.id, router]);

  // debounce the search box
  useEffect(() => {
    const t = window.setTimeout(() => setQ(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  // GET /events/:id/sales-summary (owner / Event Manager)
  const summary = useLoad<SalesSummaryDto>(manager ? event.id : null, () => api.doorSales.summary(event.id));
  // GET /events/:id/door-sales?tender=…&q=… (Door Managers too; only once the list is opened, or for the count)
  const door = usePaged<DoorSaleOrderDto>(showSales || !manager ? `${event.id}:${tender}:${q}` : null, (page) =>
    api.doorSales.list(event.id, { tender: tender === "all" ? undefined : tender, q: q || undefined, page, limit: 50 }),
  );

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

      {manager && (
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
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Button size="lg" href={`/organizer/events/${event.id}/door-sales/sell`} icon={<IconPlus size={18} />}>
          Sell Ticket
        </Button>
        <Button size="lg" variant="white" href={`/organizer/events/${event.id}/scan`} icon={<IconScan size={20} />}>
          Ticket Scanner
        </Button>
        <Button size="lg" variant="outline" onClick={() => setShowSales((v) => !v)} icon={<IconChevronDown size={18} className={showSales ? "rotate-180" : undefined} />}>
          View Door Sales{!manager && door.total != null ? ` (${door.total})` : ""}
        </Button>
      </div>

      {showSales && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="md:flex-1">
              <UnderlineTabs tabs={TENDER_TABS} value={tender} onChange={setTender} />
            </div>
            <div className="md:w-[320px]">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Order, receipt, email or phone"
                left={<IconSearch size={18} />}
                aria-label="Search door sales"
              />
            </div>
          </div>
          {door.loading || (door.error && !door.items.length) ? (
            <LoadState loading={door.loading} error={door.error} onRetry={door.reload} />
          ) : door.items.length === 0 ? (
            <EmptyState
              title={q || tender !== "all" ? "No matching door sales" : "No door sales yet"}
              sub={q || tender !== "all" ? "Try another search or payment type." : "Tickets you sell at the venue will show up here."}
            />
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {door.items.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[16px] font-semibold text-text">{saleLabel(o)}</span>
                      <span className="text-sm text-dim">
                        {o.orderNumber.startsWith("#") ? o.orderNumber : `#${o.orderNumber}`} · {stamp(o.createdAt)}
                        {o.holderName ? ` · ${o.holderName}` : ""}
                      </span>
                      <span className="text-xs text-dim">
                        {[
                          o.operator?.name && `Sold by ${o.operator.name}`,
                          o.receiptReference && `Receipt ${o.receiptReference}`,
                          o.scannedCount != null && `${o.scannedCount}/${o.ticketCount} scanned`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <StatusPill label={o.tender === "card" ? "Card" : "Cash"} tone="primary" />
                    <span className="text-[16px] font-semibold text-text">{money(fromCents(o.amountCollected ?? o.total))}</span>
                    {manager && (
                      <Button size="sm" variant="ghost" href={`/organizer/events/${event.id}/door-sales/issued?order=${o.id}`}>
                        View
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <LoadMore show={door.hasMore} loading={door.loadingMore} onClick={() => door.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
            </>
          )}
        </section>
      )}
    </div>
  );
}
