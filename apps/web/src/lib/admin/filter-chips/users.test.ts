import { buildUsersActiveFilterChips } from "@/lib/admin/filter-chips/users";
import { describe, expect, it } from "vitest";

describe("buildUsersActiveFilterChips persona", () => {
  const basePath = "/admin/clients";

  it("uses registry labels for persona chips", () => {
    const chips = buildUsersActiveFilterChips(
      basePath,
      { persona: "individual" },
      {
        persona: "individual",
      },
    );
    expect(chips).toContainEqual(
      expect.objectContaining({ id: "persona", label: "Signed up as: Individual" }),
    );
  });

  it("maps none filter to Not set label", () => {
    const chips = buildUsersActiveFilterChips(
      basePath,
      { persona: "none" },
      {
        persona: "none",
      },
    );
    expect(chips).toContainEqual(
      expect.objectContaining({ id: "persona", label: "Signed up as: Not set" }),
    );
  });

  it("leaves the view's account standing and the sort out of the chips", () => {
    const chips = buildUsersActiveFilterChips(
      basePath,
      { status: "suspended", sort: "name_asc", kycStatus: "unverified" },
      { accountStatus: "suspended", sort: "name_asc", kycStatus: "unverified" },
    );
    expect(chips.map((chip) => chip.label)).toEqual(["Identity: Not verified"]);
  });
});

describe("buildUsersActiveFilterChips LAX Auctions", () => {
  const basePath = "/admin/clients";

  it("names each option as the design words it", () => {
    const label = (laxAuctions: "joined" | "existing" | "signed_in" | "none") =>
      buildUsersActiveFilterChips(basePath, { laxAuctions }, { laxAuctions })[0]?.label;
    expect(label("joined")).toBe("LAX Auctions: joined via");
    expect(label("existing")).toBe("LAX Auctions: existing accounts");
    expect(label("signed_in")).toBe("LAX Auctions: any sign-in");
    expect(label("none")).toBe("LAX Auctions: no sign-in yet");
  });

  it("shows the first sign-in range as days, and clears both ends together", () => {
    const sp = { laxFirstFrom: "2027-02-22", laxFirstTo: "2027-02-28", kycStatus: "pending" };
    const chips = buildUsersActiveFilterChips(basePath, sp, {
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
      kycStatus: "pending",
    });
    const range = chips.find((chip) => chip.id === "laxFirst");
    expect(range?.label).toBe("First LAX Auctions sign-in: 22–28 Feb 2027");
    expect(range?.clearHref).toBe("/admin/clients?kycStatus=pending&offset=0");
  });

  it("clears the section without touching the range", () => {
    const sp = { laxAuctions: "joined", laxFirstFrom: "2027-02-22" };
    const chips = buildUsersActiveFilterChips(basePath, sp, {
      laxAuctions: "joined",
      laxFirstFrom: "2027-02-22",
    });
    expect(chips.find((chip) => chip.id === "laxAuctions")?.clearHref).toBe(
      "/admin/clients?laxFirstFrom=2027-02-22&offset=0",
    );
  });
});
