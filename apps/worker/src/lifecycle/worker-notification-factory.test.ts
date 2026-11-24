import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { WorkerNotificationFactory } from "./worker-notification-factory.js";

const factory = new WorkerNotificationFactory();
const lot = { id: "lot-1", title: "Blue Vase" } as Lot;

describe("WorkerNotificationFactory watched lots (CSW-110)", () => {
  it("uses the same words as the API factory for a lot you're watching", () => {
    expect(factory.createWatchlistStarting(lot, "user-1").title).toBe(
      "A lot you’re watching is now live",
    );
    expect(factory.createWatchlistEndingSoon(lot, "user-1").title).toBe(
      "A lot you’re watching ends soon",
    );
  });
});
