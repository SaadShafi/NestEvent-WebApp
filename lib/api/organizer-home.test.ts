import { describe, expect, it } from "vitest";
import { organizerHomePath } from "./session";

describe("BUG-04 Become Organizer / Switch Role / sign-in destination", () => {
  it("a first-time organizer lands on Create Organization", () => {
    expect(organizerHomePath(0)).toBe("/organizer/organization/new");
  });
  it("an organizer with an organization lands on the dashboard", () => {
    expect(organizerHomePath(1)).toBe("/dashboard");
    expect(organizerHomePath(3)).toBe("/dashboard");
  });
});
