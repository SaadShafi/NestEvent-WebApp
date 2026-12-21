"use client";

import { useState, type ReactNode } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import type { DoorSalesSettings, EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox, Toggle } from "@/components/ui/form";
import { IconCard, IconChevronRight, IconTicket } from "@/components/ui/icons";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconCash, IconScan, OpsPage, OpsTitle, type OpsContext } from "../_lib/ops-ui";
import { ChoicePills } from "../../new/_lib/wizard-ui";
import { doorSettings, ISSUANCE_LABEL, PAYMENT_LABEL } from "./_shared";

/** Figma "Door Sales (In-Person)": enable toggle + settings (tickets, payment methods, issuance). */
export function DoorSalesSetup({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event, ctx) => <Setup event={event} ctx={ctx} />}</OpsPage>;
}

type Sheet = "tickets" | "payment" | "issuance" | null;

function Setup({ event, ctx }: { event: EventItem; ctx: OpsContext }) {
  const toast = useToast();
  // ticket issuance has no API field: kept for this screen only
  const [issuance, setIssuance] = useState<DoorSalesSettings["issuance"]>(event.doorSales?.issuance ?? "qr");
  const settings = { ...doorSettings(event), issuance };
  const [sheet, setSheet] = useState<Sheet>(null);
  const [saving, setSaving] = useState(false);

  /** PATCH /events/:id { doorSales: { enabled, ticketTypeIds, tender }, version } */
  const save = async (patch: Partial<DoorSalesSettings>, done?: string) => {
    if (patch.issuance) setIssuance(patch.issuance);
    const next = { ...settings, ...patch };
    if (!("enabled" in patch) && !("ticketIds" in patch) && !("payment" in patch)) return true;
    setSaving(true);
    try {
      const dto = await api.events.update(event.id, {
        doorSales: { enabled: next.enabled, ticketTypeIds: next.ticketIds, tender: next.payment },
        version: event.version,
      });
      ctx.setEvent(eventFromApi(dto));
      if (done) toast(done, next.enabled ? "success" : "info");
      return true;
    } catch (e) {
      if (isApiError(e, "VERSION_CONFLICT")) {
        toast("This event was changed somewhere else. We reloaded it, try again.", "error");
        ctx.reload();
      } else toast(errorMessage(e), "error");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const selected = event.ticketTypes.filter((t) => settings.ticketIds.includes(t.id));

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>
        Door Sales
        <br />
        (In-Person)
      </OpsTitle>

      <div className="flex items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <IconCash size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[17px] font-medium text-text">Enable Door Sales</span>
          <span className="text-sm text-dim">Sell tickets at the venue</span>
        </div>
        <Toggle
          checked={settings.enabled}
          label="Enable Door Sales"
          disabled={saving}
          onChange={(v) => {
            if (saving) return;
            if (v && event.ticketTypes.length === 0) return toast("Add a ticket type to the event first", "error");
            void save({ enabled: v }, v ? "Door sales enabled" : "Door sales turned off");
          }}
        />
      </div>

      <div className={settings.enabled ? "flex flex-col gap-3" : "pointer-events-none flex flex-col gap-3 opacity-50"} aria-disabled={!settings.enabled}>
        <h2 className="text-[18px] font-semibold text-text">Settings</h2>
        <SettingRow
          icon={<IconTicket size={20} />}
          title="Select Tickets to Sell"
          sub={selected.length ? selected.map((t) => t.name).join(", ") : "No tickets selected"}
          onClick={() => setSheet("tickets")}
        />
        <SettingRow icon={<IconCard size={20} />} title="Payment Methods" sub={PAYMENT_LABEL[settings.payment]} onClick={() => setSheet("payment")} />
        <SettingRow icon={<IconScan size={20} />} title="Ticket Issuance" sub={ISSUANCE_LABEL[settings.issuance]} onClick={() => setSheet("issuance")} />
      </div>

      <Button
        variant={settings.enabled ? "primary" : "white"}
        size="lg"
        block
        href={settings.enabled ? `/organizer/events/${event.id}/door-sales/dashboard` : undefined}
        onClick={settings.enabled ? undefined : () => toast("Turn on door sales first", "info")}
      >
        Open Door Sales Dashboard
      </Button>

      <TicketsSheet key={sheet === "tickets" ? "open" : "closed"} open={sheet === "tickets"} event={event} value={settings.ticketIds} onClose={() => setSheet(null)} onSave={(ticketIds) => save({ ticketIds })} />
      <Modal open={sheet === "payment"} onClose={() => setSheet(null)} title="Payment Methods">
        <ChoicePills
          value={settings.payment}
          onChange={(payment) => {
            void save({ payment }).then((ok) => ok && setSheet(null));
          }}
          options={[
            { value: "cash", label: "Cash" },
            { value: "card", label: "Card" },
            { value: "both", label: "Both" },
          ]}
        />
      </Modal>
      <Modal open={sheet === "issuance"} onClose={() => setSheet(null)} title="Ticket Issuance">
        <ChoicePills
          value={settings.issuance}
          onChange={(issuance) => {
            void save({ issuance });
            setSheet(null);
          }}
          options={[
            { value: "qr", label: "Digital QR" },
            { value: "printed", label: "Printed" },
          ]}
        />
      </Modal>
    </div>
  );
}

function SettingRow({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-4 text-left transition hover:bg-surface-3/40">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-accent">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[17px] font-medium text-text">{title}</span>
        <span className="truncate text-sm text-dim">{sub}</span>
      </span>
      <IconChevronRight size={20} className="shrink-0 text-text" />
    </button>
  );
}

function TicketsSheet({
  open,
  event,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  event: EventItem;
  value: string[];
  onClose: () => void;
  onSave: (ids: string[]) => Promise<boolean>;
}) {
  const [ids, setIds] = useState(value);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Select Tickets to Sell">
      <div className="flex flex-col gap-3 rounded-[22px] bg-surface px-5 py-4">
        {event.ticketTypes.map((t) => (
          <div key={t.id} className="flex items-center gap-3">
            <Checkbox className="min-w-0 flex-1" checked={ids.includes(t.id)} onChange={(v) => setIds((l) => (v ? [...l, t.id] : l.filter((x) => x !== t.id)))} label={t.name} />
            <span className="text-sm font-semibold text-text">${t.price}</span>
          </div>
        ))}
      </div>
      <Button
        className="mt-5"
        block
        disabled={ids.length === 0}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await onSave(event.ticketTypes.filter((t) => ids.includes(t.id)).map((t) => t.id));
          setBusy(false);
          if (ok) onClose();
        }}
      >
        Save
      </Button>
    </Modal>
  );
}
