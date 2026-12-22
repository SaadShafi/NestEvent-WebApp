"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DISTANCE_RANGE, PRICE_RANGE, paramsFromState, stateFromParams, type FilterState } from "@/lib/search-filters";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Field, Input, RangeSlider, Select } from "@/components/ui/form";
import { IconCalendar } from "@/components/ui/icons";
import { LocationInput } from "@/components/ui/location-input";

export default function FilterPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-dim">Loading…</div>}>
      <Filter />
    </Suspense>
  );
}

function Filter() {
  const router = useRouter();
  // "Edit" on the Filter Result screen comes back here with the applied filters in the URL.
  const params = useSearchParams();
  const headerAddress = useNest((s) => s.currentLocation);
  const headerGeo = useNest((s) => s.currentGeo);
  const header = headerAddress ? { address: headerAddress, ...(headerGeo ?? {}) } : null;
  const [state, setState] = useState<FilterState>(() => stateFromParams(params, header));
  const set = (p: Partial<FilterState>) => setState((s) => ({ ...s, ...p }));
  const hasGeo = state.location?.lat != null && state.location?.lng != null;

  const apply = () => router.push(`/search?${paramsFromState(state, params.get("q")).toString()}`);
  const reset = () =>
    setState({ category: state.category, location: header, date: "", price: [...PRICE_RANGE], distance: [...DISTANCE_RANGE] });

  return (
    <FlowPage title="Filter" backHref="/search" width="sm" requireAuth={false}>
      <div className="flex flex-col gap-6">
        <Field label="Category">
          <Select
            value={state.category}
            onChange={(e) => set({ category: e.target.value })}
            options={[
              { value: "events", label: "Events" },
              { value: "organizations", label: "Organizations" },
              { value: "users", label: "Users" },
            ]}
          />
        </Field>
        <Field label="Location">
          <LocationInput value={state.location} onChange={(location) => set({ location })} placeholder="Celina, Delaware" />
        </Field>
        <Field label="Date">
          <Input
            type="date"
            value={state.date}
            onChange={(e) => set({ date: e.target.value })}
            placeholder="Any date"
            className="[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:opacity-0"
            right={<IconCalendar size={18} className="pointer-events-none" />}
          />
        </Field>
        <Field label="Price Range" hint="Leave the full range to include every price, free events too.">
          <RangeSlider
            label="Price"
            min={PRICE_RANGE[0]}
            max={PRICE_RANGE[1]}
            value={state.price}
            onChange={(price) => set({ price })}
            rightLabel="Min To Max"
            format={(n) => (n >= PRICE_RANGE[1] ? `$${n}+` : `$${n}`)}
          />
        </Field>
        <Field label="Distance" hint={hasGeo ? undefined : "Pick a location from the suggestions (or use your current location) to filter by distance."}>
          <RangeSlider
            label="Distance"
            min={DISTANCE_RANGE[0]}
            max={DISTANCE_RANGE[1]}
            value={state.distance}
            onChange={(distance) => set({ distance })}
            rightLabel={`${DISTANCE_RANGE[1]} KM`}
            format={(n) => `${n} KM`}
            disabled={!hasGeo}
          />
        </Field>
        <div className="mt-4 flex flex-col gap-3">
          <Button variant="white" size="lg" block onClick={apply}>
            Apply Filter
          </Button>
          <Button variant="ghost" size="md" block onClick={reset}>
            Reset
          </Button>
        </div>
      </div>
    </FlowPage>
  );
}
