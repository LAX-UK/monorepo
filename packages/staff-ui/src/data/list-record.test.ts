import { describe, expect, it, vi } from "vitest";
import { listRecordPager, loadListRecordPager } from "./list-record.js";

const href = (id: string) => `/lots/${id}`;

describe("listRecordPager", () => {
  it("places the record among the list's rows, with its neighbours", () => {
    expect(listRecordPager(["a", "b", "c"], "b", href, "q=rain")).toEqual({
      position: 2,
      total: 3,
      previousHref: "/lots/a",
      nextHref: "/lots/c",
      listQuery: "q=rain",
    });
  });

  it("has no neighbour past either end", () => {
    expect(listRecordPager(["a", "b"], "a", href, "")).toMatchObject({
      previousHref: null,
      nextHref: "/lots/b",
    });
    expect(listRecordPager(["a", "b"], "b", href, "")).toMatchObject({
      previousHref: "/lots/a",
      nextHref: null,
    });
  });

  it("is null when the record is not in the list", () => {
    expect(listRecordPager(["a"], "z", href, "")).toBeNull();
  });
});

describe("loadListRecordPager", () => {
  it("loads the list's rows with its own query", async () => {
    const loadIds = vi.fn(async () => ["a", "b"]);
    const pager = await loadListRecordPager({
      listQuery: "status=live&sort=-ends",
      currentId: "b",
      recordHref: href,
      loadIds,
    });
    expect(loadIds).toHaveBeenCalledWith({ status: "live", sort: "-ends" });
    expect(pager).toMatchObject({ position: 2, total: 2, listQuery: "status=live&sort=-ends" });
  });

  it("shows no pager when the record was opened on its own or the list fails", async () => {
    const loadIds = vi.fn(async () => ["a"]);
    expect(
      await loadListRecordPager({ listQuery: null, currentId: "a", recordHref: href, loadIds }),
    ).toBeNull();
    expect(loadIds).not.toHaveBeenCalled();
    expect(
      await loadListRecordPager({
        listQuery: "q=a",
        currentId: "a",
        recordHref: href,
        loadIds: async () => {
          throw new Error("down");
        },
      }),
    ).toBeNull();
  });
});
