import { describe, expect, it } from "vitest";
import { hasRole, roleRank } from "./roles.js";

describe("Workspace Role Seam (roleRank & hasRole)", () => {
  it("defines strict ascending ranks for member < admin", () => {
    expect(roleRank.member).toBe(1);
    expect(roleRank.admin).toBe(2);
  });

  it("evaluates hasRole across all role combinations", () => {
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("admin", "member")).toBe(true);

    expect(hasRole("member", "admin")).toBe(false);
    expect(hasRole("member", "member")).toBe(true);
  });

  it("returns false when role is missing or undefined", () => {
    expect(hasRole(undefined, "member")).toBe(false);
    expect(hasRole(null, "member")).toBe(false);
  });
});
