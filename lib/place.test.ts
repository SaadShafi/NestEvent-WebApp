import { describe, expect, it } from "vitest";
import { cityError, countryError, findCountry, locationPayload, mapFieldErrors, placeErrors, zipcodeError } from "./place";

const COUNTRIES = [
  { code: "GB", name: "United Kingdom" },
  { code: "PK", name: "Pakistan" },
  { code: "TR", name: "Türkiye" },
  { code: "US", name: "United States" },
];

describe("BUG-02 findCountry", () => {
  it("matches a code, a name (any case) and geocoder aliases", () => {
    expect(findCountry(COUNTRIES, "pk")?.name).toBe("Pakistan");
    expect(findCountry(COUNTRIES, "  pakistan ")?.code).toBe("PK");
    expect(findCountry(COUNTRIES, "United States of America")?.code).toBe("US");
    expect(findCountry(COUNTRIES, "Turkey")?.code).toBe("TR");
    expect(findCountry(COUNTRIES, "Narnia")).toBeUndefined();
    expect(findCountry(COUNTRIES, "")).toBeUndefined();
  });
});

describe("BUG-02 country, city and zipcode rules", () => {
  it("Country and City are required", () => {
    expect(placeErrors(COUNTRIES, { country: "", city: "  ", zipcode: "" })).toEqual({
      country: "Country is required",
      city: "City is required",
    });
  });
  it("rejects QA's values 12345, @@@ and !!##", () => {
    expect(countryError(COUNTRIES, "12345")).toBe("Choose a country from the list");
    expect(cityError("@@@")).toMatch(/valid city/);
    expect(cityError("12345")).toMatch(/valid city/);
    expect(zipcodeError("!!##")).toMatch(/letters, digits/);
  });
  it("accepts real places, including accents and non-Latin names", () => {
    for (const c of ["Lahore", "São Paulo", "L'Aquila", "St. Gallen", "Stoke-on-Trent", "کراچی"]) expect(cityError(c)).toBeUndefined();
    expect(countryError(COUNTRIES, "Pakistan")).toBeUndefined();
  });
  it("zipcode is optional and alphanumeric", () => {
    expect(zipcodeError("")).toBeUndefined();
    expect(zipcodeError("", true)).toBe("Zipcode is required");
    expect(zipcodeError("SW1A 1AA")).toBeUndefined();
    expect(zipcodeError("54000")).toBeUndefined();
  });
  it("does not block while the country list is still loading", () => {
    expect(countryError([], "Pakistan")).toBeUndefined();
    expect(countryError([], "")).toBe("Country is required");
  });
});

describe("BUG-02 locationPayload: no silent fallback", () => {
  it("sends the visible Country and City, not the geocoded ones", () => {
    const body = locationPayload({
      country: "",
      city: "",
      zipcode: "",
      location: { address: "1 Mall Road, Lahore", lat: 31.5, lng: 74.3, city: "Lahore", country: "Pakistan" } as never,
    });
    expect(body).toEqual({ address: "1 Mall Road, Lahore", city: "", country: "", zipcode: undefined, lat: 31.5, lng: 74.3 });
  });
  it("trims values", () => {
    expect(locationPayload({ country: " Pakistan ", city: " Lahore ", zipcode: " 54000 ", location: null })).toEqual({
      address: undefined,
      city: "Lahore",
      country: "Pakistan",
      zipcode: "54000",
      lat: undefined,
      lng: undefined,
    });
  });
});

describe("mapFieldErrors", () => {
  it("strips location. and keeps other paths", () => {
    expect(mapFieldErrors({ "location.city": "City is required", "socials.x": "bad", name: "Name is required" })).toEqual({
      city: "City is required",
      "socials.x": "bad",
      name: "Name is required",
    });
  });
});

describe("mapFieldErrors wording", () => {
  it("hides API route names from users", () => {
    expect(mapFieldErrors({ "location.country": "Country must be a country from GET /discovery/countries" })).toEqual({
      country: "Choose a country from the list",
    });
  });
});
