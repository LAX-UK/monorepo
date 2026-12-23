import { describe, expect, it } from "vitest";
import { NOTIFICATION_PREFERENCE_EVENTS } from "./notification-preferences-registry";

describe("notification preference words (CSW-110)", () => {
  it("calls followed lots 'Watching', as the nav and lot pages do", () => {
    const watching = NOTIFICATION_PREFERENCE_EVENTS.find((event) => event.id === "watchlist");
    expect(watching?.label).toBe("Watching");
    expect(watching?.description).toBe(
      "When lots you’re watching open or have important activity.",
    );
    for (const event of NOTIFICATION_PREFERENCE_EVENTS) {
      expect(`${event.label} ${event.description}`).not.toMatch(/watchlist/i);
    }
  });
});
