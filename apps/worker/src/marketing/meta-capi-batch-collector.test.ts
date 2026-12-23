import { MARKETING_CONSENT_NOT_GRANTED_REASON } from "@auction/marketing-events";
import type { ResolvedMarketingEvent } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { MetaCapiBatchCollector } from "./meta-capi-batch-collector.js";

function resolved(consent: unknown): ResolvedMarketingEvent {
  return {
    eventId: "evt-1",
    name: "Purchase",
    consent,
    userData: {},
  } as unknown as ResolvedMarketingEvent;
}

describe("MetaCapiBatchCollector consent", () => {
  it("skips an event without marketing consent and never publishes it", async () => {
    const publishBatch = vi.fn().mockResolvedValue([{ status: "sent", vendor: "meta_capi" }]);
    const onOutcome = vi.fn().mockResolvedValue(undefined);
    const collector = new MetaCapiBatchCollector({ publishBatch } as never, onOutcome, 1);
    const event = resolved({ marketing: false, analytics: false, basis: "legitimate_interest" });

    await collector.add(event);
    await collector.flush();

    expect(onOutcome).toHaveBeenCalledWith(event, {
      status: "skipped",
      reason: MARKETING_CONSENT_NOT_GRANTED_REASON,
    });
    expect(publishBatch).not.toHaveBeenCalled();
  });

  it("publishes a consented event", async () => {
    const publishBatch = vi.fn().mockResolvedValue([{ status: "sent", vendor: "meta_capi" }]);
    const onOutcome = vi.fn().mockResolvedValue(undefined);
    const collector = new MetaCapiBatchCollector({ publishBatch } as never, onOutcome, 1);
    const event = resolved({ marketing: true, analytics: true, basis: "consent" });

    await collector.add(event);

    expect(publishBatch).toHaveBeenCalledWith([event]);
  });
});

describe("MetaCapiBatchCollector withdrawal while buffered", () => {
  it("drops a buffered event whose row is no longer claimed and sends the rest", async () => {
    const publishBatch = vi.fn().mockResolvedValue([{ status: "sent", vendor: "meta_capi" }]);
    const onOutcome = vi.fn().mockResolvedValue(undefined);
    const claimed = new Set(["evt-keep"]);
    const collector = new MetaCapiBatchCollector(
      { publishBatch } as never,
      onOutcome,
      100,
      60_000,
      1000,
      null,
      async (id) => claimed.has(id),
    );
    const consent = { marketing: true, analytics: false, basis: "consent" };
    const withdrawn = { ...resolved(consent), eventId: "evt-withdrawn" };
    const kept = { ...resolved(consent), eventId: "evt-keep" };

    await collector.add(withdrawn);
    await collector.add(kept);
    await collector.flush();

    expect(publishBatch).toHaveBeenCalledTimes(1);
    expect(publishBatch).toHaveBeenCalledWith([kept]);
    expect(onOutcome).toHaveBeenCalledTimes(1);
    expect(onOutcome).not.toHaveBeenCalledWith(withdrawn, expect.anything());
  });

  it("publishes nothing when every buffered row was withdrawn", async () => {
    const publishBatch = vi.fn();
    const onOutcome = vi.fn();
    const collector = new MetaCapiBatchCollector(
      { publishBatch } as never,
      onOutcome,
      100,
      60_000,
      1000,
      null,
      async () => false,
    );
    await collector.add(resolved({ marketing: true, analytics: false, basis: "consent" }));
    await collector.flush();
    expect(publishBatch).not.toHaveBeenCalled();
    expect(onOutcome).not.toHaveBeenCalled();
  });
});
