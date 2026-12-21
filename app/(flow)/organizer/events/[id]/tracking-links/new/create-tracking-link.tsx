"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { eventLinks, TRACKING_SOURCES, trackingUrl } from "@/lib/marketing";
import { useNest } from "@/lib/store";
import type { EventItem, TrackingLink, TrackingSource } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { OpsPage, OpsTitle } from "../../_lib/ops-ui";
import { EventMiniCard, SourceIcon } from "../../_lib/marketing-ui";
import { InfoNote } from "../../../new/_lib/wizard-ui";

/** Figma "Create Tracking Link": event (changeable), Link Name, Source / Destination tiles → Create Tracking Link. */
export function CreateTrackingLink({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event) => <Form event={event} />}</OpsPage>;
}

function Form({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const updateEvent = useNest((s) => s.updateEvent);
  const allEvents = useNest((s) => s.events);
  const myEvents = useMemo(() => allEvents.filter((e) => e.status !== "draft"), [allEvents]);
  const [name, setName] = useState("");
  const [source, setSource] = useState<TrackingSource | null>(null);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState<string>();

  const create = () => {
    const list = eventLinks(event);
    if (!name.trim()) return setError("Give the link a name");
    if (!source) return setError("Pick where you'll share this link");
    if (list.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())) return setError("A link with this name already exists");
    const now = new Date().toISOString();
    const link: TrackingLink = { id: uid("lnk"), name: name.trim(), source, url: trackingUrl(event.id, name), clicks: 0, sales: 0, revenue: 0, createdAt: now };
    updateEvent(event.id, { trackingLinks: [link, ...list] });
    toast("Tracking link created", "success");
    router.push(`/organizer/events/${event.id}/tracking-links/${link.id}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Create Tracking Link</OpsTitle>
      <EventMiniCard
        event={event}
        action={
          <Button size="sm" variant="ghost" onClick={() => setPicker(true)}>
            Change
          </Button>
        }
      />
      <Field label="Link Name">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          placeholder="Eg Instagram Story, TikTok Promo"
          maxLength={40}
        />
      </Field>
      <Field label="Source / Destination">
        <div className="grid grid-cols-3 gap-3">
          {TRACKING_SOURCES.map((s) => {
            const on = s === source;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setSource(s);
                  setError(undefined);
                }}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-[22px] border px-2 py-4 text-[13px] font-medium transition",
                  on ? "border-accent bg-accent/10 text-text" : "border-transparent bg-surface text-muted hover:bg-surface-3",
                )}
              >
                <span className={on ? "text-accent" : "text-text"}>
                  <SourceIcon source={s} size={24} />
                </span>
                {s}
              </button>
            );
          })}
        </div>
      </Field>
      <InfoNote>Every click and ticket sale from this link is tracked, so you can see which channel brings guests.</InfoNote>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button size="lg" block onClick={create}>
        Create Tracking Link
      </Button>

      <Modal open={picker} onClose={() => setPicker(false)} title="Choose Event">
        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {myEvents.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setPicker(false);
                if (e.id !== event.id) router.push(`/organizer/events/${e.id}/tracking-links/new`);
              }}
              className={cn("flex items-center gap-3 rounded-[18px] border bg-surface px-3 py-3 text-left transition hover:bg-surface-3", e.id === event.id ? "border-accent" : "border-transparent")}
            >
              <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[12px] bg-surface-3">
                <Image src={e.cover} alt="" fill sizes="48px" className="object-cover" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">{e.title}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
