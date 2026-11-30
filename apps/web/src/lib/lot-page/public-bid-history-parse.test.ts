import { describe, expect, it } from "vitest";
import { parsePublicBidHistory } from "./public-bid-history-parse";

const entry = (over: Record<string, unknown>) => ({
  amount: "100.00",
  channel: "online",
  placedAt: "2026-11-26T10:00:00.000Z",
  isViewer: false,
  ...over,
});

describe("parsePublicBidHistory", () => {
  it("keeps a two-digit paddle ending", () => {
    const history = parsePublicBidHistory({ entries: [entry({ paddleEnding: "47" })], total: 1 });
    expect(history?.entries[0]?.paddleEnding).toBe("47");
  });

  it.each([undefined, null, "", "7", "147", "1047", 47, "ab"])(
    "drops %j, so a full paddle can never be shown",
    (value) => {
      const history = parsePublicBidHistory({
        entries: [entry({ paddleEnding: value })],
        total: 1,
      });
      expect(history?.entries[0]?.paddleEnding).toBeNull();
    },
  );
});
