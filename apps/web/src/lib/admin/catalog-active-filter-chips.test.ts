import { describe, expect, it } from "vitest";
import {
  buildFulfilmentActiveFilterChips,
  buildLotsActiveFilterChips,
  buildSalesActiveFilterChips,
  buildSubmissionsActiveFilterChips,
} from "./catalog-active-filter-chips";

describe("buildLotsActiveFilterChips", () => {
  it("builds clear hrefs for search and entity filters", () => {
    const chips = buildLotsActiveFilterChips(
      { q: "vase", artistId: "a1", offset: "10" },
      {
        q: "vase",
        artistId: "a1",
        artistName: "Picasso",
        saleId: "",
        categoryId: "",
        activeLens: "all",
      },
    );
    expect(chips).toHaveLength(2);
    expect(chips[0]?.label).toContain("vase");
    expect(chips[0]?.clearHref).not.toContain("q=");
    expect(chips[1]?.label).toContain("Picasso");
    expect(chips[1]?.clearHref).not.toContain("artistId=");
  });
});

describe("buildSalesActiveFilterChips", () => {
  it("humanizes the delivery and settlement filters", () => {
    const chips = buildSalesActiveFilterChips(
      { lens: "ended", delivery: "online", settlement: "by_hand" },
      { deliveryMode: "online", settlement: "by_hand" },
    );
    expect(chips.find((c) => c.id === "deliveryMode")?.label).toBe("Delivery: Online");
    expect(chips.find((c) => c.id === "settlement")?.label).toBe("Settlement: By hand (ATG)");
  });

  it("shows the departments as one chip that clears only the departments", () => {
    const chips = buildSalesActiveFilterChips(
      { lens: "live", department: "w,a", delivery: "online" },
      {
        deliveryMode: "online",
        departments: [
          { id: "w", name: "Watches" },
          { id: "a", name: "Fine art" },
        ],
      },
    );
    const chip = chips.find((c) => c.id === "department");
    expect(chip?.label).toBe("Department: Watches, Fine art");
    expect(chip?.clearHref).not.toContain("department=");
    expect(chip?.clearHref).toContain("delivery=online");
    expect(chip?.clearHref).toContain("lens=live");
  });

  it("clears a retired Closed link's settlement back to the Ended tab", () => {
    const chips = buildSalesActiveFilterChips(
      { lens: "closed", lifecycle: "closed" },
      { settlement: "to_settle" },
    );
    expect(chips.find((c) => c.id === "settlement")?.clearHref).toBe(
      "/admin/sales?lens=ended&offset=0",
    );
  });

  it("includes the sort chip, and a setup chip that clears back to Drafts", () => {
    const chips = buildSalesActiveFilterChips(
      { lens: "setup", sort: "startAsc" },
      { sort: "startAsc", setupFilter: true },
    );
    expect(chips.find((c) => c.id === "sort")?.label).toContain("Starting soonest");
    expect(chips.find((c) => c.id === "needsSetup")?.clearHref).toBe(
      "/admin/sales?lens=drafts&sort=startAsc&offset=0",
    );
  });
});

describe("buildFulfilmentActiveFilterChips", () => {
  it("shows status chip when filtered", () => {
    const chips = buildFulfilmentActiveFilterChips(
      { status: "awaiting_release" },
      { status: "awaiting_release" },
    );
    expect(chips).toHaveLength(1);
    expect(chips[0]?.label).toContain("Awaiting release");
    expect(chips[0]?.clearHref).not.toContain("status=");
  });
});

describe("buildSubmissionsActiveFilterChips", () => {
  it("builds category chip with name", () => {
    const chips = buildSubmissionsActiveFilterChips(
      { categoryId: "cat-1", q: "vase" },
      { q: "vase", categoryId: "cat-1", categoryName: "Ceramics" },
    );
    expect(chips).toHaveLength(2);
    expect(chips.find((c) => c.id === "categoryId")?.label).toContain("Ceramics");
    expect(chips.find((c) => c.id === "categoryId")?.clearHref).not.toContain("categoryId=");
  });

  it("builds quality gaps chip when active", () => {
    const chips = buildSubmissionsActiveFilterChips({ qualityGaps: "1" }, { qualityGaps: true });
    expect(chips).toHaveLength(1);
    expect(chips[0]?.label).toContain("Quality gaps");
    expect(chips[0]?.clearHref).not.toContain("qualityGaps=");
  });

  it("builds assigned-to-me and SLA sort chips when active", () => {
    const chips = buildSubmissionsActiveFilterChips(
      { assignedTo: "me", sort: "sla" },
      { assignedToMe: true, sort: "sla" },
    );
    expect(chips.find((c) => c.id === "assignedTo")?.label).toBe("Assigned to me");
    expect(chips.find((c) => c.id === "sort")?.label).toContain("SLA");
    expect(chips.find((c) => c.id === "assignedTo")?.clearHref).not.toContain("assignedTo=");
    expect(chips.find((c) => c.id === "sort")?.clearHref).not.toContain("sort=");
  });
});
