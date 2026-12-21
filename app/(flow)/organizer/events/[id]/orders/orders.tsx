"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { errorMessage } from "@/lib/api";
import { formatEventDate } from "@/lib/data";
import type { EventItem } from "@/lib/types";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconChevronRight } from "@/components/ui/icons";
import { ticketCount, ticketLabel, useEventOrders } from "../_lib/event-ops";
import { LoadMore, LoadState, OpsPage, UnderlineTabs } from "../_lib/ops-ui";

type Tab = "scanned" | "not";
const TABS: { value: Tab; label: string }[] = [
  { value: "scanned", label: "Scanned" },
  { value: "not", label: "Not Scanned" },
];

export function Orders({ id }: { id: string }) {
  return (
    <OpsPage id={id} title="Orders" width="md">
      {(event) => <OrdersList event={event} />}
    </OpsPage>
  );
}

/** Orders (Figma): Scanned / Not Scanned tabs, one card per order → Orders #NG… detail. */
function OrdersList({ event }: { event: EventItem }) {
  const toast = useToast();
  const { orders, loading, error, reload, hasMore, loadingMore, loadMore } = useEventOrders(event);
  const [tab, setTab] = useState<Tab>("scanned");

  // only orders that hold admissions: paid / refund requested / partly refunded (not pending, expired, cancelled, refunded)
  const rows = useMemo(
    () =>
      orders
        .filter((o) => ["paid", "refund_requested", "refund_declined", "partially_refunded"].includes(o.status))
        .filter((o) => (tab === "scanned" ? o.scannedCount > 0 : o.scannedCount === 0)),
    [orders, tab],
  );
  const more = () => loadMore().catch((e) => toast(errorMessage(e), "error"));

  return (
    <div className="flex max-w-[640px] flex-col gap-8">
      <UnderlineTabs tabs={TABS} value={tab} onChange={setTab} />

      {loading || (error && !orders.length) ? (
        <LoadState loading={loading} error={error} onRetry={reload} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={tab === "scanned" ? "No scanned tickets yet" : orders.length ? "Every order is scanned" : "No orders yet"}
          sub={
            tab === "scanned"
              ? "Orders appear here once one of their tickets is scanned at the door."
              : orders.length
                ? "Nothing left to check in."
                : "No orders for this event yet."
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {rows.map((order) => {
            const qty = ticketCount(order);
            return (
              <Link
                key={order.id}
                href={`/organizer/events/${event.id}/orders/${order.id}`}
                className="flex items-center gap-4 rounded-[30px] bg-surface px-5 py-5 transition hover:bg-surface-3 sm:rounded-[34px] sm:px-7"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  <div className="flex items-start gap-4">
                    <Avatar src={order.buyerAvatar} alt={order.buyerName} size={70} className="max-sm:!h-14 max-sm:!w-14" />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[18px] font-semibold text-text sm:text-[22px]">{order.buyerName}</span>
                      <span className="truncate text-[13px] text-text/90 sm:text-[16px]">
                        {qty} {qty === 1 ? "Ticket" : "Tickets"} · {order.number}
                      </span>
                      <span className="truncate text-[13px] text-text/90 sm:text-[16px]">{formatEventDate(event)}</span>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="text-[17px] font-bold text-text sm:text-[21px]">Ticket Type</span>
                    <span className="truncate text-[13px] text-text/90 sm:text-[16px]">{ticketLabel(order)}</span>
                  </div>
                </div>
                <IconChevronRight size={26} className="shrink-0 text-text/80" />
              </Link>
            );
          })}
        </div>
      )}
      <LoadMore show={hasMore && !loading} loading={loadingMore} onClick={more} />
    </div>
  );
}
