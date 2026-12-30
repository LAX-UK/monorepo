import { buildLotsListPageModel } from "@/lib/admin/build-lots-list-page-model";
import { lotActiveLensId, lotLensItems } from "@/lib/admin/catalog/lots-lenses";
import { describe, expect, it } from "vitest";

describe("buildLotsListPageModel", () => {
  it("maps attention lens to draft + needsPhotos query", () => {
    const model = buildLotsListPageModel(
      { lens: "attention", needsPhotos: "1", status: "draft" },
      { withdrawalsPending: 2 },
    );
    expect(model.activeLens).toBe("attention");
    expect(model.attentionLens).toBe(true);
    expect(model.query.needsPhotos).toBe(true);
    expect(model.query.status).toBe("draft");
  });

  it("exposes hasListFilters when advanced filters are active", () => {
    const model = buildLotsListPageModel({ q: "vase", artistId: "a1" }, { withdrawalsPending: 0 });
    expect(model.hasListFilters).toBe(true);
  });

  it("defaults to all lens", () => {
    const model = buildLotsListPageModel({}, { withdrawalsPending: 0 });
    expect(model.activeLens).toBe("all");
    expect(lotActiveLensId({})).toBe("all");
  });

  it("has the Sales words for its tabs, in the Sales order", () => {
    expect(lotLensItems({}).map((l) => l.label)).toEqual([
      "All",
      "Drafts",
      "Upcoming",
      "Live",
      "Ended",
      "Withdrawn",
    ]);
  });

  it("adds a withdrawal requests tab only while there are requests, or when it is open", () => {
    expect(lotLensItems({}, 2).at(-1)).toMatchObject({ id: "withdrawals" });
    expect(lotLensItems({}, 0).some((l) => l.id === "withdrawals")).toBe(false);
    expect(lotLensItems({}, 0, "withdrawals").at(-1)).toMatchObject({ id: "withdrawals" });
  });

  it("filters each lifecycle tab by its stored status", () => {
    const statusOf = (lens: string) =>
      buildLotsListPageModel({ lens }, { withdrawalsPending: 0 }).query.status;
    expect(statusOf("draft")).toBe("draft");
    expect(statusOf("upcoming")).toBe("scheduled");
    expect(statusOf("live")).toBe("active");
    expect(statusOf("ended")).toBe("ended");
    expect(statusOf("withdrawn")).toBe("cancelled");
  });

  it("opens the tab of a link that names only a stored status", () => {
    expect(lotActiveLensId({ status: "scheduled" })).toBe("upcoming");
    expect(lotActiveLensId({ status: "cancelled" })).toBe("withdrawn");
    expect(lotActiveLensId({ status: "ended" })).toBe("ended");
  });
});
