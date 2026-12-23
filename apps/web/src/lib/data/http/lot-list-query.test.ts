import { describe, expect, it } from "vitest";
import { buildLotListQuery } from "./lot-list-query";

describe("buildLotListQuery ids", () => {
  it("sends the ids as one comma list", () => {
    expect(buildLotListQuery({ ids: ["a", "b"], limit: 100 })).toMatchObject({
      ids: "a,b",
      limit: "100",
    });
  });

  it("sends no ids when there are none", () => {
    expect(buildLotListQuery({ ids: [] })).not.toHaveProperty("ids");
    expect(buildLotListQuery({})).not.toHaveProperty("ids");
  });
});
