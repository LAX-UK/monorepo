import { describe, expect, it } from "vitest";
import { ALERT_ROW_COPY } from "./alert-matrix-copy";

describe("alert settings words (CSW-110)", () => {
  it("names the watched-lots switch Watching, as the page, the inbox and the emails do", () => {
    expect(ALERT_ROW_COPY.watching.label).toBe("Watching");
    for (const row of Object.values(ALERT_ROW_COPY)) {
      expect(`${row.label} ${row.description}`).not.toMatch(/watchlist|saved lot/i);
    }
  });
});
