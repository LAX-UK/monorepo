import { describe, expect, it } from "vitest";
import { commandSearchCopy } from "./command-palette.js";

describe("commandSearchCopy", () => {
  it("promises records only when the app searches them", () => {
    expect(commandSearchCopy(true)).toEqual({
      label: "Search pages and records",
      placeholder: "Search pages and records…",
      description: "Type to find a page or a record, then press Enter to open it.",
    });
    expect(commandSearchCopy(false)).toEqual({
      label: "Search pages",
      placeholder: "Search pages…",
      description: "Type to find a page, then press Enter to open it.",
    });
  });
});
