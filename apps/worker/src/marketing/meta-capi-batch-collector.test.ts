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
