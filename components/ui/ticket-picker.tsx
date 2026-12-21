"use client";

import { useState } from "react";
import type { EventItem, TicketGroup, TicketType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Checkbox, Counter } from "./form";
import { IconChevronDown, IconLock } from "./icons";

export function ticketMeta(t: TicketType) {
  const parts = [`$${t.price}`, `Qty ${t.quantity.toLocaleString("en-US")}`, `Max ${t.maxPerOrder}`];
  if (t.ageRestriction) parts.push(t.ageRestriction);
  if (t.saleEnds) parts.push(`Sale ends ${t.saleEnds}`);
  return parts.join(" · ");
}

export type TicketBlock = { kind: "group"; group: TicketGroup; tickets: TicketType[] } | { kind: "ticket"; ticket: TicketType };

/** Ticket types in display order, with visible groups collapsed into one block. `only` limits the ticket ids. */
export function ticketBlocks(event: Pick<EventItem, "ticketTypes" | "ticketGroups">, only?: string[]): TicketBlock[] {
  const types = only ? event.ticketTypes.filter((t) => only.includes(t.id)) : event.ticketTypes;
  const groups = (event.ticketGroups ?? []).filter((g) => g.visible);
  const grouped = new Set<string>();
  const out: TicketBlock[] = [];
  for (const t of types) {
    if (grouped.has(t.id)) continue;
    const g = groups.find((x) => x.ticketIds.includes(t.id));
    const tickets = g ? types.filter((x) => g.ticketIds.includes(x.id)) : [];
    if (g && tickets.length > 1) {
      tickets.forEach((x) => grouped.add(x.id));
      out.push({ kind: "group", group: g, tickets });
    } else out.push({ kind: "ticket", ticket: t });
  }
  return out;
}

export function TicketRow({ t, value, reason, onChange }: { t: TicketType; value: number; reason?: string; onChange: (n: number) => void }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 rounded-[24px] border bg-surface-2 px-5 py-5 transition sm:flex-nowrap sm:px-7 sm:py-6",
        value > 0 ? "border-accent" : "border-transparent",
        reason && "opacity-70",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-[22px] font-semibold text-text">{t.name}</p>
        <p className="text-[14px] text-muted">{ticketMeta(t)}</p>
        {reason && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-accent">
            <IconLock size={13} /> {reason}
          </p>
        )}
      </div>
      {!reason && <Counter value={value} onChange={onChange} min={0} max={t.maxPerOrder} />}
    </div>
  );
}

/** Ticket group card: tier checkboxes + one quantity stepper + Add To Cart (Figma Cart). */
export function GroupCard({
  group,
  tickets,
  qty,
  reasonFor,
  onAdd,
  addLabel = "Add To Cart",
}: {
  addLabel?: string;
  group: TicketGroup;
  tickets: TicketType[];
  qty: Record<string, number>;
  reasonFor: (t: TicketType) => string | undefined;
  onAdd: (patch: Record<string, number>) => void;
}) {
  const inCart = tickets.filter((t) => (qty[t.id] ?? 0) > 0);
  const [open, setOpen] = useState(true);
  const [picked, setPicked] = useState<string[]>(() => inCart.map((t) => t.id));
  const [count, setCount] = useState(() => (inCart.length ? qty[inCart[0].id] : 1));
  const maxCount = Math.min(...tickets.filter((t) => picked.includes(t.id)).map((t) => t.maxPerOrder), 99);
  const from = Math.min(...tickets.map((t) => t.price));

  return (
    <div className={cn("rounded-[24px] border bg-surface-2 transition", inCart.length ? "border-accent" : "border-transparent")}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-5 text-left sm:px-7">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[22px] font-semibold text-text">{group.name}</span>
          <span className="text-[14px] text-muted">
            {group.description ? `${group.description} · ` : ""}From ${from} · {tickets.length} tiers
          </span>
        </span>
        <IconChevronDown size={20} className={cn("shrink-0 text-text transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 px-5 pb-6 sm:px-7">
          <div className="flex flex-col gap-3 rounded-[20px] bg-surface px-4 py-4">
            {tickets.map((t) => {
              const reason = reasonFor(t);
              return (
                <div key={t.id} className="flex items-center gap-3">
                  {reason ? (
                    <span className="flex min-w-0 flex-1 items-center gap-2.5 text-sm text-dim">
                      <IconLock size={16} className="shrink-0" />
                      <span className="truncate">
                        {t.name} <span className="text-xs text-accent">· {reason}</span>
                      </span>
                    </span>
                  ) : (
                    <Checkbox
                      className="min-w-0 flex-1"
                      checked={picked.includes(t.id)}
                      onChange={(v) => setPicked((p) => (v ? [...p, t.id] : p.filter((x) => x !== t.id)))}
                      label={t.name}
                    />
                  )}
                  <span className="text-sm font-semibold text-text">${t.price}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[15px] font-medium text-text">Tickets Quantity</span>
            <Counter value={Math.min(count, maxCount)} onChange={setCount} min={1} max={maxCount} />
          </div>
          <Button
            variant="white"
            block
            disabled={picked.length === 0 && inCart.length === 0}
            onClick={() => onAdd(Object.fromEntries(tickets.map((t) => [t.id, picked.includes(t.id) && !reasonFor(t) ? Math.min(count, maxCount) : 0])))}
          >
            {picked.length === 0 && inCart.length ? "Remove" : inCart.length ? "Update" : addLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
