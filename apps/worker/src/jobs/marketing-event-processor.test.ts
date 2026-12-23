import { MARKETING_CONSENT_NOT_GRANTED_REASON } from "@auction/marketing-events";
import type { MarketingEvent } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { WorkerEnv } from "../env.js";
import {
  type MarketingEventProcessorDeps,
  applyMarketingPublishOutcome,
  processMarketingEventJob,
} from "./marketing-event-processor.js";

vi.mock("../lib/marketing-events-enabled.js", () => ({ isMarketingEventsEnabled: () => true }));

function makeEvent(consent: unknown): MarketingEvent {
  return {
    eventId: "evt-1",
    name: "Purchase",
    eventTime: 1_700_000_000,
    actionSource: "website",
    userIdOrAnon: { kind: "user", userId: "u1" },
    consent,
    customData: {},
  } as unknown as MarketingEvent;
}

function setup() {
  const outbox = {
    claimSingle: vi.fn().mockResolvedValue(true),
    isClaimed: vi.fn().mockResolvedValue(true),
    claimStuckBatch: vi.fn(),
    applyPublishOutcome: vi.fn().mockResolvedValue(null),
    purgeStaleTerminal: vi.fn(),
  };
  const identityResolver = { resolve: vi.fn().mockResolvedValue({}) };
  const sgtmPublisher = { publish: vi.fn().mockResolvedValue({ status: "sent", vendor: "sgtm" }) };
  const enqueueCapiBatch = vi.fn().mockResolvedValue(undefined);
  const deps = {
    marketingEventOutboxWorker: outbox,
    env: {} as WorkerEnv,
    log: { info: vi.fn(), debug: vi.fn(), warn: vi.fn() },
    identityResolver,
    sgtmPublisher,
    enqueueCapiBatch,
  } as unknown as MarketingEventProcessorDeps;
  return { deps, outbox, identityResolver, sgtmPublisher, enqueueCapiBatch };
}

describe("processMarketingEventJob consent", () => {
  it.each([
    [
      "legacy legitimate_interest basis",
      { marketing: false, analytics: false, basis: "legitimate_interest" },
    ],
    ["marketing denied", { marketing: false, analytics: true, basis: "consent" }],
    ["missing consent", undefined],
  ])("skips and never publishes (%s)", async (_label, consent) => {
    const { deps, outbox, identityResolver, sgtmPublisher, enqueueCapiBatch } = setup();
    const event = makeEvent(consent);

    await processMarketingEventJob(deps, event);

    expect(outbox.applyPublishOutcome).toHaveBeenCalledWith(event, {
      status: "skipped",
      reason: MARKETING_CONSENT_NOT_GRANTED_REASON,
    });
    expect(identityResolver.resolve).not.toHaveBeenCalled();
    expect(sgtmPublisher.publish).not.toHaveBeenCalled();
    expect(enqueueCapiBatch).not.toHaveBeenCalled();
  });

  it("publishes a consented event", async () => {
    const { deps, outbox, identityResolver, sgtmPublisher } = setup();
    const event = makeEvent({ marketing: true, analytics: true, basis: "consent" });

    await processMarketingEventJob(deps, event);

    expect(identityResolver.resolve).toHaveBeenCalledOnce();
    expect(sgtmPublisher.publish).toHaveBeenCalledOnce();
    expect(outbox.applyPublishOutcome).toHaveBeenCalledWith(event, {
      status: "sent",
      vendor: "sgtm",
    });
  });

  it("passes the event click ids to the identity resolver", async () => {
    const { deps, identityResolver } = setup();
    const event = {
      ...makeEvent({ marketing: true, analytics: false, basis: "consent" }),
      clickIds: { fbp: "fb.1.1.a", fbc: "fb.1.1.b" },
    } as MarketingEvent;

    await processMarketingEventJob(deps, event);

    expect(identityResolver.resolve).toHaveBeenCalledWith(event.userIdOrAnon, event.clickIds);
  });

  it("passes no click ids when the event has none", async () => {
    const { deps, identityResolver } = setup();
    const event = makeEvent({ marketing: true, analytics: false, basis: "consent" });

    await processMarketingEventJob(deps, event);

    expect(identityResolver.resolve).toHaveBeenCalledWith(event.userIdOrAnon, undefined);
  });
});

describe("processMarketingEventJob withdrawal while claimed", () => {
  it("drops the event before any send when a withdrawal skipped the claimed row", async () => {
    const { deps, outbox, sgtmPublisher, enqueueCapiBatch } = setup();
    outbox.isClaimed.mockResolvedValue(false);
    const event = makeEvent({
      marketing: true,
      analytics: false,
      basis: "consent",
      source: "carried",
      capturedAt: Math.floor(Date.now() / 1000),
    });

    await processMarketingEventJob(deps, event);

    expect(sgtmPublisher.publish).not.toHaveBeenCalled();
    expect(enqueueCapiBatch).not.toHaveBeenCalled();
    expect(outbox.applyPublishOutcome).not.toHaveBeenCalled();
  });

  it("logs the event name only, never the event id", async () => {
    const { deps } = setup();
    const event = {
      ...makeEvent({ marketing: true, analytics: true, basis: "consent" }),
      eventId: "payment_captured_user-secret",
    } as MarketingEvent;
    await processMarketingEventJob(deps, event);
    const log = deps.log as unknown as Record<string, ReturnType<typeof vi.fn>>;
    await applyMarketingPublishOutcome({
      marketingEventOutboxWorker: deps.marketingEventOutboxWorker,
      env: deps.env,
      log: deps.log,
      event,
      outcome: { status: "sent", vendor: "sgtm" } as never,
    });
    expect(JSON.stringify([log.info?.mock.calls, log.debug?.mock.calls])).not.toContain(
      "user-secret",
    );
  });
});
