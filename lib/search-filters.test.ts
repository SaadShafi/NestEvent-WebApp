import { describe, expect, it } from "vitest";
import { DISTANCE_RANGE, PRICE_RANGE, appliedFromParams, eventQuery, filterSummary, paramsFromState, stateFromParams } from "./search-filters";

const empty = () => stateFromParams(new URLSearchParams());
const roundTrip = (s: ReturnType<typeof empty>) => appliedFromParams(paramsFromState(s));
const lahore = { address: "Lahore, Pakistan", lat: 31.52, lng: 74.35 };

describe("BUG-05 untouched filter sends no price", () => {
  it("sliders start at the full range", () => {
    expect(empty().price).toEqual(PRICE_RANGE);
    expect(empty().distance).toEqual(DISTANCE_RANGE);
  });
  it("Apply with no changes sends no price (free events included)", () => {
    const q = eventQuery(roundTrip(empty()));
    expect(q).toEqual({});
    expect(q.priceMin).toBeUndefined();
    expect(q.priceMax).toBeUndefined();
  });
  it("only the changed side is sent", () => {
    expect(eventQuery(roundTrip({ ...empty(), price: [0, 100] }))).toEqual({ priceMax: 10000 });
    expect(eventQuery(roundTrip({ ...empty(), price: [20, 500] }))).toEqual({ priceMin: 2000 });
    expect(eventQuery(roundTrip({ ...empty(), price: [150, 250] }))).toEqual({ priceMin: 15000, priceMax: 25000 });
  });
  it("Edit restores the applied values", () => {
    const p = paramsFromState({ ...empty(), price: [20, 80], date: "2027-01-05" });
    const back = stateFromParams(p);
    expect(back.price).toEqual([20, 80]);
    expect(back.date).toBe("2027-01-05");
  });
  it("old links with the full range are not a filter", () => {
    expect(appliedFromParams(new URLSearchParams("min=0&max=500"))).toEqual({});
  });
});

describe("BUG-06 distance is sent with coordinates, or not at all", () => {
  it("sends lat, lng, radiusMinKm and radiusKm", () => {
    const q = eventQuery(roundTrip({ ...empty(), location: lahore, distance: [25, 40] }));
    expect(q).toEqual({ lat: 31.52, lng: 74.35, radiusMinKm: 25, radiusKm: 40 });
  });
  it("a minimum alone keeps the API's 500 km outer radius", () => {
    expect(eventQuery(roundTrip({ ...empty(), location: lahore, distance: [100, 500] }))).toMatchObject({ radiusMinKm: 100, radiusKm: 500 });
  });
  it("without coordinates no distance is sent and none is shown", () => {
    const a = roundTrip({ ...empty(), location: { address: "Lahore" }, distance: [25, 40] });
    expect(a.geo).toBeUndefined();
    expect(eventQuery(a)).toEqual({ city: "Lahore" });
    expect(filterSummary(a)).toBe("Lahore");
  });
  it("a hand-edited URL with distance but no coordinates applies no distance", () => {
    const a = appliedFromParams(new URLSearchParams("dmin=25&dist=40"));
    expect(a).toEqual({});
    expect(filterSummary(a)).toBe("");
  });
  it("prefills Location from the header", () => {
    expect(stateFromParams(new URLSearchParams(), lahore).location).toEqual(lahore);
    expect(stateFromParams(new URLSearchParams("loc=Karachi"), lahore).location?.address).toBe("Karachi");
  });
  it("the label matches the request", () => {
    const a = roundTrip({ ...empty(), location: lahore, distance: [25, 40], price: [0, 100] });
    expect(filterSummary(a)).toBe("Lahore, Pakistan · Up to $100 · 25–40 km");
    expect(eventQuery(a)).toEqual({ priceMax: 10000, lat: 31.52, lng: 74.35, radiusMinKm: 25, radiusKm: 40 });
  });
});
