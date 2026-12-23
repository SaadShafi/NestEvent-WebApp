/**
 * BUG-02: Country / City / Zipcode rules shared by Profile Setup, Edit Profile and Create Organization.
 * They mirror the API (Nest-Event-Backend src/common/utils/countries.ts) so a bad value is caught before any request.
 */
import type { Dto } from "@/lib/api";

export type Country = Dto.CountryDto;

/** Letters in any script, plus spaces, periods, apostrophes and hyphens; must start with a letter. */
export const PLACE_NAME = /^(?=.*\p{L})[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
/** Letters, digits, spaces and hyphens; 2 to 10 characters, starting with a letter or digit. */
export const ZIPCODE = /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/;

/** Names geocoders return that differ from the API's English names. */
const ALIASES: Record<string, string> = {
  usa: "US", "united states of america": "US", uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB",
  "northern ireland": "GB", turkey: "TR", "türkiye": "TR", uae: "AE", "czech republic": "CZ", "south korea": "KR",
  "north korea": "KP", russia: "RU", "ivory coast": "CI", burma: "MM", "cape verde": "CV", swaziland: "SZ",
  macedonia: "MK", "vatican city": "VA", palestine: "PS", "hong kong": "HK", macau: "MO",
};

const key = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** The country in `list` matching a code, an English name or a common alias. */
export function findCountry(list: readonly Country[], value: string | null | undefined): Country | undefined {
  if (!value?.trim()) return undefined;
  const k = key(value);
  const code = k.length === 2 ? k.toUpperCase() : ALIASES[k];
  return list.find((c) => (code ? c.code === code : key(c.name) === k));
}

export function countryError(list: readonly Country[], value: string): string | undefined {
  if (!value.trim()) return "Country is required";
  // the list may still be loading; the API checks again
  if (list.length && !findCountry(list, value)) return "Choose a country from the list";
  return undefined;
}

export function cityError(value: string): string | undefined {
  const v = value.trim();
  if (!v) return "City is required";
  if (v.length > 100) return "City must be 100 characters or fewer";
  if (!PLACE_NAME.test(v)) return "Enter a valid city name (letters, spaces, hyphens and apostrophes)";
  return undefined;
}

export function zipcodeError(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? "Zipcode is required" : undefined;
  if (!ZIPCODE.test(v)) return "Zipcode can contain only letters, digits, spaces and hyphens (2–10 characters)";
  return undefined;
}

export interface PlaceErrors {
  country?: string;
  city?: string;
  zipcode?: string;
}

export function placeErrors(list: readonly Country[], v: { country: string; city: string; zipcode: string }, zipRequired = false): PlaceErrors {
  const out: PlaceErrors = {};
  const country = countryError(list, v.country);
  const city = cityError(v.city);
  const zipcode = zipcodeError(v.zipcode, zipRequired);
  if (country) out.country = country;
  if (city) out.city = city;
  if (zipcode) out.zipcode = zipcode;
  return out;
}

/**
 * API `error.fields` → form keys. Strips a prefix ("location.") and keeps the rest,
 * e.g. { "location.city": "…", "socials.x": "…" } → { city: "…", "socials.x": "…" }.
 */
export function mapFieldErrors(fields: Record<string, string>, renames: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, msg] of Object.entries(fields)) {
    const k = renames[path] ?? path.replace(/^location\./, "");
    // API wording such as "must be a country from GET /discovery/countries" is not for end users
    out[k] ??= /GET \//.test(msg) ? (k === "country" ? "Choose a country from the list" : "Choose a value from the list") : msg;
  }
  return out;
}

/**
 * PATCH body `location` from the form. Country and City are exactly what the form shows (BUG-02: no silent
 * fallback to the geocoded Location); the picked Location only adds its address and coordinates.
 */
export function locationPayload(f: {
  country: string;
  city: string;
  zipcode: string;
  location: { address?: string; lat?: number; lng?: number } | null;
}): Dto.LocationDto {
  return {
    address: f.location?.address?.trim() || undefined,
    city: f.city.trim(),
    country: f.country.trim(),
    zipcode: f.zipcode.trim() || undefined,
    lat: f.location?.lat,
    lng: f.location?.lng,
  };
}

let cache: Promise<Country[]> | null = null;

/** GET /discovery/countries once per page load. */
export function loadCountries(): Promise<Country[]> {
  if (!cache) {
    cache = import("@/lib/api")
      .then(({ api }) => api.discovery.countries())
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}
