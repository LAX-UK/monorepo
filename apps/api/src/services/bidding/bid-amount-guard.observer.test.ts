import { describe, expect, it, vi } from "vitest";
import { MetricsBidAmountGuardObserver } from "./bid-amount-guard.observer.js";

describe("MetricsBidAmountGuardObserver", () => {
  it("counts the outcome by channel and logs the lot, channel, outcome and multiple only", () => {
    const log = vi.fn();
    const count = vi.fn();
    new MetricsBidAmountGuardObserver(log, count).record({
      outcome: "shadow_would_confirm",
      channel: "web",
      lotId: "lot-1",
      multiple: 22,
    });
    expect(count).toHaveBeenCalledWith("shadow_would_confirm", "web");
    expect(log).toHaveBeenCalledWith(
      {
        event: "bid_amount_guard",
        lot_id: "lot-1",
        channel: "web",
        outcome: "shadow_would_confirm",
        multiple: 22,
      },
      "bid amount guard",
    );
  });

  it("says why a token was not accepted, still without a name or an amount", () => {
    const log = vi.fn();
    new MetricsBidAmountGuardObserver(log, vi.fn()).record({
      outcome: "confirm_invalid",
      channel: "telephone",
      lotId: "lot-1",
      multiple: null,
      rejection: "expired",
    });
    const [fields] = log.mock.calls[0] ?? [];
    expect(fields).toMatchObject({ rejection: "expired", multiple: null });
    expect(Object.keys(fields).sort()).toEqual(
      ["channel", "event", "lot_id", "multiple", "outcome", "rejection"].sort(),
    );
  });

  it("counts into the API's metrics registry under the documented name", async () => {
    const { metricsRegistry } = await import("../../middleware/metrics.js");
    new MetricsBidAmountGuardObserver(vi.fn()).record({
      outcome: "refused_ceiling",
      channel: "web",
      lotId: "lot-1",
      multiple: null,
    });
    const text = await metricsRegistry.metrics();
    expect(text).toMatch(
      /auction_api_bid_amount_guard_total\{outcome="refused_ceiling",channel="web"\} 1/,
    );
  });
});
