import { describe, expect, it } from "vitest";
import { ORG_FIELDS, firstError, imageFileError, orgApiErrors, orgFormErrors, type OrgFormValues } from "./org-form";

const COUNTRIES = [{ code: "PK", name: "Pakistan" }];
const blank: OrgFormValues = {
  name: "", type: "", description: "", categories: [], email: "", phone: "",
  country: "", city: "", zipcode: "", location: null,
};
const full: OrgFormValues = {
  cover: "https://cdn/c.jpg", logo: "https://cdn/l.png", name: "Night Bloom", type: "nightclub",
  description: "Late-night events", categories: ["promoter"], email: "", phone: "",
  country: "Pakistan", city: "Lahore", zipcode: "54000", location: { address: "1 Mall Road, Lahore" },
};

describe("BUG-07 Create Organization flags every mandatory field at once", () => {
  it("an empty submit flags all ten mandatory fields", () => {
    const e = orgFormErrors(blank, COUNTRIES);
    expect(Object.keys(e).sort()).toEqual(
      ["categories", "city", "country", "cover", "description", "location", "logo", "name", "type", "zipcode"].sort(),
    );
    expect(e.email).toBeUndefined();
    expect(e.phone).toBeUndefined();
  });
  it("a complete form passes", () => {
    expect(orgFormErrors(full, COUNTRIES)).toEqual({});
  });
  it("name is 2–60 characters and bio at most 200", () => {
    expect(orgFormErrors({ ...full, name: "N" }, COUNTRIES).name).toMatch(/2–60/);
    expect(orgFormErrors({ ...full, name: "x".repeat(61) }, COUNTRIES).name).toMatch(/2–60/);
    expect(orgFormErrors({ ...full, description: "x".repeat(201) }, COUNTRIES).description).toMatch(/200/);
  });
  it("optional email and phone are checked only when filled", () => {
    expect(orgFormErrors({ ...full, email: "nope" }, COUNTRIES).email).toBeDefined();
    expect(orgFormErrors({ ...full, phone: "12" }, COUNTRIES).phone).toBeDefined();
  });
  it("focus goes to the first field in form order", () => {
    expect(firstError(orgFormErrors(blank, COUNTRIES))).toBe(ORG_FIELDS[0]);
    expect(firstError({ zipcode: "x", name: "y" })).toBe("name");
  });
});

describe("BUG-07 images are JPG or PNG, max 10 MB", () => {
  it.each([
    [{ type: "image/jpeg", size: 1000 }, undefined],
    [{ type: "image/png", size: 10 * 1024 * 1024 }, undefined],
    [{ type: "image/webp", size: 1000 }, "Use a JPG or PNG image"],
    [{ type: "image/gif", size: 1000 }, "Use a JPG or PNG image"],
    [{ type: "image/png", size: 10 * 1024 * 1024 + 1 }, "Images can be at most 10 MB"],
    [{ type: "", size: 10, name: "logo.PNG" }, undefined],
  ])("%j", (file, expected) => {
    expect(imageFileError(file)).toBe(expected);
  });
});

describe("BUG-07 API field errors map to the form", () => {
  it("maps nested and array paths", () => {
    expect(
      orgApiErrors({
        "location.address": "Address is required",
        "location.city": "City is required",
        "categories.0": "bad",
        description: "Description is required",
        "socials.x": "X must be a valid link",
        unknownThing: "ignored",
      }),
    ).toEqual({
      location: "Address is required",
      city: "City is required",
      categories: "bad",
      description: "Description is required",
      "socials.x": "X must be a valid link",
    });
  });
});
