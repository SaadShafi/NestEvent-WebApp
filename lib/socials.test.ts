import { describe, expect, it } from "vitest";
import { ApiError } from "./api/client";
import {
  INVALID_LINK,
  buildSocialsPayload,
  socialErrors,
  socialFieldErrors,
  socialLinkError,
  socialsForCreate,
  socialsFromApi,
} from "./socials";

const row = (url: string, on = true) => ({ url, on });
const blankRows = { instagram: row(""), x: row(""), youtube: row(""), snapchat: row("") };

describe("BUG-01 buildSocialsPayload (Profile Setup, Edit Profile, Edit Organization)", () => {
  it("never sends an empty string", () => {
    const body = buildSocialsPayload(blankRows);
    expect(Object.values(body)).not.toContain("");
  });

  it("no links: every shown link is null (remove)", () => {
    expect(buildSocialsPayload(blankRows)).toEqual({ instagram: null, x: null, youtube: null, snapchat: null });
  });

  it("one link plus three blanks", () => {
    expect(buildSocialsPayload({ ...blankRows, x: row("  https://x.com/nest  ") })).toEqual({
      instagram: null,
      x: "https://x.com/nest",
      youtube: null,
      snapchat: null,
    });
  });

  it("four links", () => {
    const body = buildSocialsPayload({
      instagram: row("https://instagram.com/a"),
      x: row("https://x.com/b"),
      youtube: row("https://youtube.com/@c"),
      snapchat: row("https://snapchat.com/add/d"),
    });
    expect(body).toEqual({
      instagram: "https://instagram.com/a",
      x: "https://x.com/b",
      youtube: "https://youtube.com/@c",
      snapchat: "https://snapchat.com/add/d",
    });
  });

  it("clearing a saved link sends null", () => {
    const body = buildSocialsPayload({ ...blankRows, instagram: row("") }, { instagram: "https://instagram.com/old" });
    expect(body.instagram).toBeNull();
  });

  it("a link switched off is removed", () => {
    expect(buildSocialsPayload({ ...blankRows, x: row("https://x.com/b", false) }).x).toBeNull();
  });

  it("keeps links the form does not show (tiktok, website)", () => {
    const body = buildSocialsPayload(blankRows, { tiktok: "https://tiktok.com/@t", website: null });
    expect(body.tiktok).toBe("https://tiktok.com/@t");
    expect("website" in body).toBe(false);
  });
});

describe("BUG-01 socialsForCreate (Create Organization)", () => {
  it("no links: sends nothing", () => {
    expect(socialsForCreate(blankRows)).toBeUndefined();
  });
  it("only filled, enabled links", () => {
    expect(socialsForCreate({ ...blankRows, x: row("https://x.com/b"), youtube: row("https://youtube.com/@c", false) })).toEqual({
      x: "https://x.com/b",
    });
  });
});

describe("BUG-01 socialLinkError", () => {
  it.each(["", "   ", null, undefined])("blank %j is allowed", (v) => {
    expect(socialLinkError(v)).toBeUndefined();
  });
  it.each(["https://instagram.com/nest", "http://x.com/a?b=1", "https://www.youtube.com/@nest"])("valid %s", (v) => {
    expect(socialLinkError(v)).toBeUndefined();
  });
  it.each(["instagram", "x.com/nest", "ftp://x.com/a", "javascript:alert(1)", "https://nest", "https://ex ample.com"])("invalid %s", (v) => {
    expect(socialLinkError(v)).toBe(INVALID_LINK);
  });
  it("rejects links over 500 characters", () => {
    expect(socialLinkError(`https://x.com/${"a".repeat(500)}`)).toMatch(/at most 500/);
  });
  it("only checks links that are switched on", () => {
    expect(socialErrors({ ...blankRows, x: row("nope"), youtube: row("nope", false) })).toEqual({ x: INVALID_LINK });
  });
});

describe("BUG-01 socialFieldErrors maps API errors to rows", () => {
  it("class-validator details", () => {
    const e = new ApiError(400, "VALIDATION_ERROR", "Validation failed", ["socials.x must be a URL address", "bio must be shorter"]);
    expect(socialFieldErrors(e)).toEqual({ x: INVALID_LINK });
  });
  it("ignores other errors", () => {
    expect(socialFieldErrors(new ApiError(409, "DISPLAY_NAME_TAKEN", "taken"))).toEqual({});
    expect(socialFieldErrors(new Error("x"))).toEqual({});
  });
});

describe("socialsFromApi", () => {
  it("drops null and empty links", () => {
    expect(socialsFromApi({ instagram: null, x: "https://x.com/a", youtube: "" })).toEqual({ x: "https://x.com/a" });
    expect(socialsFromApi(undefined)).toBeUndefined();
  });
});
