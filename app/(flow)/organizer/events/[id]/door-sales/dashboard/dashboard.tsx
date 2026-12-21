"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { money } from "@/lib/data";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconChevronDown, IconPlus } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { useEventOps, stamp, ticketCount, ticketLabel } from "../../_lib/event-ops";
import { IconScan, OpsPage, OpsTitle, StatusPill } from "../../_lib/ops-ui";
import { doorSettings, StatTile } from "../_shared";

/** Figma "Door Sales Dashboard": Online Sold / Door Sales / Total Sold + Sell Ticket, Ticket Scanner, View Door Sales. */
export function DoorSalesDashboard({ id }: { id: string }) {
  return <OpsPage id={id} width="lg">{(event) => <Dashboard event={event} />}</OpsPage>;
}

function Dashboard({ event }: { event: EventItem }) {
  const router = useRouter();
  const { orders } = useEventOps(event);
  const [showSales, setShowSales] = useState(false);
  const enabled = doorSettings(event).enabled;

  useEffect(() => {
    if (!enabled) router.replace(`/organizer/events/${event.id}/door-sales`);
  }, [enabled, event.id, router]);

  const live = orders.filter((o) => o.refund !== "refunded");
  const door = live.filter((o) => o.source === "door");
  const doorCount = door.reduce((n, o) => n + ticketCount(o), 0);
  const onlineCount = live.filter((o) => o.source !== "door").reduce((n, o) => n + ticketCount(o), 0);
  const doorRevenue = door.reduce((n, o) => n + o.total, 0);

  return (
    <div className="flex flex-col gap-8">
      <OpsTitle event={event}>
        Door Sales
        <br />
        Dashboard
      </OpsTitle>

      <section className="flex flex-col gap-4">
        <h2 className="text-[18px] font-semibold text-text">Sales Overview</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Online Sold" value={onlineCount} />
          <StatTile label="Door Sales" value={doorCount} />
          <StatTile label="Total Sold" value={onlineCount + doorCount} accent />
        </div>
        <p className="text-sm text-muted">Door revenue: {money(doorRevenue)}</p>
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
        (door.length === 0 ? (
          <EmptyState title="No door sales yet" sub="Tickets you sell at the venue will show up here." />
        ) : (
          <ul className="flex flex-col gap-3">
            {door.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[16px] font-semibold text-text">{ticketLabel(o)}</span>
                  <span className="text-sm text-dim">
                    #{o.number} · {stamp(o.createdAt)}
                  </span>
                </div>
                <StatusPill label={o.buyerName.replace("Door Sale · ", "")} tone="primary" />
                <span className="text-[16px] font-semibold text-text">{money(o.total)}</span>
                <Button size="sm" variant="ghost" href={`/organizer/events/${event.id}/door-sales/issued?order=${o.id}`}>
                  View
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
