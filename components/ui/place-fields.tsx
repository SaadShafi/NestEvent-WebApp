"use client";

/** BUG-02: searchable Country dropdown (GET /discovery/countries) and a City field limited to that country. */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { searchPlaces, type GeoSuggestion } from "@/lib/geo";
import { findCountry, loadCountries, type Country } from "@/lib/place";
import type { LocationValue } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Field, Input } from "./form";
import { IconChevronDown, IconPin } from "./icons";
import { LocationInput } from "./location-input";
import { Spinner } from "./primitives";

/** Countries from the API; [] while loading or when the request failed. */
export function useCountries(): Country[] {
  const [list, setList] = useState<Country[]>([]);
  useEffect(() => {
    let live = true;
    loadCountries()
      .then((l) => live && setList(l))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return list;
}

const boxClass = (invalid?: boolean, disabled?: boolean) =>
  cn(
    "flex h-13 items-center rounded-full border bg-surface pl-5 pr-3 transition focus-within:border-border-soft",
    invalid ? "border-danger/60" : "border-transparent",
    disabled && "opacity-60",
  );

const listClass = "absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-72 overflow-auto rounded-[20px] border border-border bg-[#141414] p-2 shadow-2xl";

/** Combobox keyboard handling shared by both fields. */
function useCombo<T>(items: T[], onPick: (t: T) => void) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && open && items[active]) {
      e.preventDefault();
      onPick(items[active]);
      setOpen(false);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  };
  return { open, setOpen, active, setActive, onKeyDown };
}

function useOutside(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [ref, close]);
}

export function CountrySelect({
  value,
  onChange,
  countries,
  invalid,
  id,
  placeholder = "Select country",
  describedBy,
}: {
  /** Country name (as stored by the API). */
  value: string;
  onChange: (name: string, code?: string) => void;
  countries: Country[];
  invalid?: boolean;
  id?: string;
  placeholder?: string;
  describedBy?: string;
}) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = findCountry(countries, value);
  const [text, setText] = useState(selected?.name ?? value);
  const [typing, setTyping] = useState(false);

  // follow outside changes (e.g. picking a Location fills Country)
  const shown = selected?.name ?? value;
  const [prev, setPrev] = useState(shown);
  if (prev !== shown) {
    setPrev(shown);
    setText(shown);
  }

  const matches = useMemo(() => {
    const q = typing ? text.trim().toLowerCase() : "";
    const l = q ? countries.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q) : countries;
    return l.slice(0, 300);
  }, [countries, text, typing]);

  const pick = (c: Country) => {
    onChange(c.name, c.code);
    setText(c.name);
    setTyping(false);
  };
  const combo = useCombo(matches, pick);
  const close = () => {
    combo.setOpen(false);
    setTyping(false);
    // free text that matches a country is accepted; anything else stays visible so validation flags it
    const m = findCountry(countries, text);
    if (m && m.name !== value) onChange(m.name, m.code);
    else if (!m && text !== value) onChange(text.trim());
  };
  useOutside(wrapRef, close);

  return (
    <div ref={wrapRef} className="relative">
      <div className={boxClass(invalid)}>
        <input
          id={id}
          role="combobox"
          aria-expanded={combo.open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={text}
          placeholder={countries.length ? placeholder : "Loading countries…"}
          onChange={(e) => {
            setText(e.target.value);
            setTyping(true);
            combo.setOpen(true);
            combo.setActive(0);
            if (!e.target.value) onChange("");
          }}
          onFocus={() => combo.setOpen(true)}
          onBlur={(e) => {
            if (!wrapRef.current?.contains(e.relatedTarget as Node)) close();
          }}
          onKeyDown={combo.onKeyDown}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-text placeholder:text-dim"
        />
        <IconChevronDown size={16} className="shrink-0 text-dim" />
      </div>
      {combo.open && matches.length > 0 && (
        <ul id={listId} role="listbox" className={listClass}>
          {matches.map((c, i) => (
            <li key={c.code} role="option" aria-selected={c.name === selected?.name}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  pick(c);
                  combo.setOpen(false);
                }}
                onMouseEnter={() => combo.setActive(i)}
                className={cn(
                  "flex w-full rounded-[14px] px-3 py-2 text-left text-sm text-text",
                  i === combo.active ? "bg-surface" : "hover:bg-surface",
                )}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** City text field with suggestions limited to the chosen country. Disabled until a country is picked. */
export function CityInput({
  value,
  onChange,
  countryCode,
  invalid,
  id,
  describedBy,
  placeholder = "City",
}: {
  value: string;
  onChange: (city: string, s?: GeoSuggestion) => void;
  countryCode?: string;
  invalid?: boolean;
  id?: string;
  describedBy?: string;
  placeholder?: string;
}) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<GeoSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const disabled = !countryCode;

  const pick = (s: GeoSuggestion) => {
    onChange(s.city ?? s.label.split(",")[0].trim(), s);
    setItems([]);
    setQuery("");
  };
  const combo = useCombo(items, pick);
  useOutside(wrapRef, () => combo.setOpen(false));

  useEffect(() => {
    const q = query.trim();
    if (!countryCode || q.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchPlaces(q, ctrl.signal, { countryCode, cities: true });
        if (ctrl.signal.aborted) return;
        // one row per city name
        const seen = new Set<string>();
        setItems(
          res.filter((s) => {
            const name = (s.city ?? s.label.split(",")[0]).trim().toLowerCase();
            if (!name || seen.has(name)) return false;
            seen.add(name);
            return true;
          }),
        );
      } catch {
        /* aborted / offline: free text still works */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 320);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, countryCode]);

  return (
    <div ref={wrapRef} className="relative">
      <div className={boxClass(invalid, disabled)}>
        <input
          id={id}
          role="combobox"
          aria-expanded={combo.open && items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          disabled={disabled}
          placeholder={disabled ? "Pick a country first" : placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setQuery(e.target.value);
            if (e.target.value.trim().length < 2) setItems([]);
            combo.setOpen(true);
            combo.setActive(0);
          }}
          onKeyDown={combo.onKeyDown}
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-text placeholder:text-dim disabled:cursor-not-allowed"
        />
        {loading && <Spinner className="h-4 w-4" />}
      </div>
      {combo.open && items.length > 0 && (
        <ul id={listId} role="listbox" className={listClass}>
          {items.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === combo.active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  pick(s);
                  combo.setOpen(false);
                }}
                onMouseEnter={() => combo.setActive(i)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-[14px] px-3 py-2 text-left",
                  i === combo.active ? "bg-surface" : "hover:bg-surface",
                )}
              >
                <IconPin size={16} className="mt-0.5 shrink-0 text-accent" />
                <span className="text-sm text-text">{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface PlaceValue {
  country: string;
  /** ISO code of `country`, when known (limits City suggestions). */
  countryCode?: string;
  city: string;
  zipcode: string;
  location: LocationValue | null;
}

/**
 * Country, City, Location and Zipcode as used by Profile Setup, Edit Profile and Create Organization.
 * Picking a Location fills Country, City and Zipcode visibly; they can then be changed.
 */
export function PlaceBlock({
  value,
  onChange,
  errors,
  countries,
  zipRequired = false,
  locationLabel = "Location",
  idPrefix = "place",
}: {
  value: PlaceValue;
  onChange: (patch: Partial<PlaceValue>) => void;
  errors: { country?: string; city?: string; zipcode?: string; location?: string; address?: string };
  countries: Country[];
  zipRequired?: boolean;
  locationLabel?: string;
  idPrefix?: string;
}) {
  const code = value.countryCode ?? findCountry(countries, value.country)?.code;
  const err = (k: string) => (errors as Record<string, string | undefined>)[k];
  const locErr = err("location") ?? err("address");
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Country" error={err("country")}>
          <CountrySelect
            id={`${idPrefix}-country`}
            value={value.country}
            countries={countries}
            invalid={!!err("country")}
            onChange={(country, countryCode) => {
              // a different country makes the City (and its suggestions) stale
              const changed = (countryCode ?? country) !== (code ?? value.country);
              onChange({ country, countryCode, ...(changed && value.city ? { city: "" } : {}) });
            }}
          />
        </Field>
        <Field label="City" error={err("city")}>
          <CityInput
            id={`${idPrefix}-city`}
            value={value.city}
            countryCode={code}
            invalid={!!err("city")}
            onChange={(city, s) => onChange({ city, ...(s?.zipcode && !value.zipcode ? { zipcode: s.zipcode } : {}) })}
          />
        </Field>
      </div>
      <Field label={locationLabel} error={locErr}>
        <div id={`${idPrefix}-location`} data-field-error={locErr ? "true" : undefined}>
          <LocationInput
            value={value.location}
            onChange={(v) => {
              if (!v) return onChange({ location: null });
              const c = findCountry(countries, v.countryCode) ?? findCountry(countries, v.country);
              onChange({
                location: v,
                ...(c ? { country: c.name, countryCode: c.code } : {}),
                ...(v.city ? { city: v.city } : {}),
                ...(v.zipcode ? { zipcode: v.zipcode } : {}),
              });
            }}
            placeholder="Enter Location"
          />
        </div>
      </Field>
      <Field label={zipRequired ? "Zipcode" : "Zipcode (Optional)"} error={err("zipcode")}>
        <Input
          id={`${idPrefix}-zipcode`}
          placeholder="Enter"
          value={value.zipcode}
          onChange={(e) => onChange({ zipcode: e.target.value })}
          maxLength={10}
          autoComplete="postal-code"
          invalid={!!err("zipcode")}
        />
      </Field>
    </>
  );
}
