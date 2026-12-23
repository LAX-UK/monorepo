import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { isRecordId, requireRecordId } from "./record-id";

const ID = "3f6c1d52-8a47-4e0b-9c15-2b7a64d8e901";

describe("isRecordId", () => {
  it("accepts a full id, whatever its case", () => {
    expect(isRecordId(ID)).toBe(true);
    expect(isRecordId(ID.toUpperCase())).toBe(true);
  });

  it.each([
    ["a short word", "abc"],
    ["an id cut short", ID.slice(0, 35)],
    ["an id with a character added", `${ID}0`],
    ["an id with trailing text", `${ID}/x`],
    ["an empty segment", ""],
    ["a slug", "winter-evening-sale"],
  ])("rejects %s", (_name, segment) => {
    expect(isRecordId(segment)).toBe(false);
  });
});

describe("requireRecordId", () => {
  it("passes a full id and answers not found for anything else", () => {
    expect(() => requireRecordId(ID)).not.toThrow();
    expect(() => requireRecordId(ID.slice(0, 35))).toThrow("NEXT_NOT_FOUND");
  });
});
