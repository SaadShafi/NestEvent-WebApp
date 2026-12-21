"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { money } from "@/lib/data";
import { TAX_RATE } from "@/lib/pricing";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { IconMastercard } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { MarketingPage } from "../../_shared";

const DURATIONS = [1, 3, 7, 14].map((d) => ({ value: String(d), label: `${d} ${d === 1 ? "Day" : "Days"}` }));

/** Figma "Boost Event" payment: event, Duration, Daily Budget, Start, Order Summary, card → Boost payment / Skip boost. */
export function CreateBoost() {
  const router = useRouter();
  const toast = useToast();
  const preset = useSearchParams().get("event");
  const allEvents = useNest((s) => s.events);
  const events = useMemo(() => allEvents.filter((e) => e.status === "live"), [allEvents]);
  const addBoost = useNest((s) => s.addBoost);
  const [eventId, setEventId] = useState(preset && events.some((e) => e.id === preset) ? preset : events[0]?.id ?? "");
  const [days, setDays] = useState("3");
  const [daily, setDaily] = useState("25");
  const [start, setStart] = useState<"now" | "schedule">("now");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  const budget = Number(days) * (Number(daily) || 0);
  const tax = Math.round(budget * TAX_RATE * 100) / 100;
  const total = Math.round((budget + tax) * 100) / 100;
  const back = "/organizer/marketing/boost";

  const pay = () => {
    if (!eventId) return toast("Publish an event first", "error");
    if (!(Number(daily) >= 5)) return toast("Daily budget must be at least $5", "error");
    if (start === "schedule" && !date) return toast("Pick a start date", "error");
    setBusy(true);
    addBoost({
      eventId,
      days: Number(days),
      dailyBudget: Number(daily),
      total,
      startsAt: start === "now" ? new Date().toISOString() : new Date(`${date}T09:00:00`).toISOString(),
    });
    toast(`Boost started for ${days} ${days === "1" ? "day" : "days"}`, "success");
    router.push(back);
  };

  return (
    <MarketingPage title="Boost Event" sub="Paid event boosting." back={back}>
      {events.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">You have no live events to boost.</p>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,420px)] lg:justify-between">
          <div className="flex flex-col gap-6">
            <Field label="Event">
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)} options={events.map((e) => ({ value: e.id, label: e.title }))} />
            </Field>
            <Field label="Boost Duration">
              <Select value={days} onChange={(e) => setDays(e.target.value)} options={DURATIONS} />
            </Field>
            <Field label="Daily Budget">
              <Input type="number" min={5} step="5" value={daily} onChange={(e) => setDaily(e.target.value)} left={<span>$</span>} />
            </Field>
            <Field label="Start">
              <Select
                value={start}
                onChange={(e) => setStart(e.target.value as "now" | "schedule")}
                options={[
                  { value: "now", label: "Immediately" },
                  { value: "schedule", label: "Schedule" },
                ]}
              />
            </Field>
            {start === "schedule" && (
              <Field label="Start Date">
                <Input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className="[color-scheme:dark]" />
              </Field>
            )}
          </div>

          <div className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-5">
            <h3 className="text-[20px] font-semibold text-text">Order Summary</h3>
            <dl className="flex flex-col gap-2 text-[13px]">
              <Line label="Duration" value={`${days} ${days === "1" ? "day" : "days"}`} />
              <Line label="Daily budget" value={money(Number(daily) || 0)} />
              <Line label="Tax fee" value={money(tax)} />
              <div className="mt-1 flex justify-between text-[20px] font-semibold">
                <dt className="text-text">Total Payment</dt>
                <dd className="text-text">{money(total)}</dd>
              </div>
            </dl>
            <h4 className="mt-2 text-[17px] font-semibold text-text">Payment method</h4>
            <div className="flex h-16 items-center gap-3 rounded-full bg-surface px-4">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#2a1a0c]">
                <IconMastercard size={26} />
              </span>
              <span className="flex flex-1 flex-col">
                <span className="text-[15px] font-medium text-text">Debit/Credit Card</span>
                <span className="text-xs tracking-[0.2em] text-muted">•••• •••• •••• 1121</span>
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Button variant="white" size="lg" onClick={pay} loading={busy}>
                Boost payment
              </Button>
              <Button variant="primary" size="lg" href={back}>
                Skip boost
              </Button>
            </div>
          </div>
        </div>
      )}
    </MarketingPage>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className="text-text">{value}</dd>
    </div>
  );
}
