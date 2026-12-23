import { describe, expect, it } from "vitest";
import { eligibleEventId, verifiedPostFields, verifiedPostTip } from "./verified-post";

const ev = (eventId: string) => ({ eventId, title: eventId, postableUntil: "2027-01-01T00:00:00Z" });

describe("BUG-03 verified event post", () => {
  it("is disabled with a tip when the user has no eligible events", () => {
    expect(verifiedPostTip(0, true)).toMatch(/ticket or RSVP/);
    expect(verifiedPostTip(null, true)).toMatch(/Checking/);
    expect(verifiedPostTip(0, false)).toMatch(/Sign in/);
    expect(verifiedPostTip(2, true)).toBeUndefined();
  });

  it("only accepts an event from the eligible list", () => {
    expect(eligibleEventId([ev("a"), ev("b")], "b")).toBe("b");
    expect(eligibleEventId([ev("a")], "zzz")).toBe("");
    expect(eligibleEventId([], "a")).toBe("");
    expect(eligibleEventId(null, "a")).toBe("");
  });

  it("cannot submit a verified post without an event", () => {
    expect(verifiedPostFields(true, "")).toBeNull();
    expect(verifiedPostFields(true, "e1")).toEqual({ verified: true, eventId: "e1" });
    expect(verifiedPostFields(false, "")).toEqual({});
  });
});
