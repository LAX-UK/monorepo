import { describe, expect, it } from "vitest";
import { parseRevalidateTags } from "./revalidate-request";

describe("parseRevalidateTags", () => {
  it("accepts the three catalogue tags the home page and the sale pages read", () => {
    expect(
      parseRevalidateTags({ tags: ["catalogue-home", "catalogue-sales", "catalogue-lots"] }),
    ).toEqual(["catalogue-home", "catalogue-sales", "catalogue-lots"]);
  });

  it("still refuses tags outside the public catalogue", () => {
    expect(parseRevalidateTags({ tags: ["catalogue-press"] })).toBeNull();
    expect(parseRevalidateTags({ tags: [] })).toBeNull();
  });
});
