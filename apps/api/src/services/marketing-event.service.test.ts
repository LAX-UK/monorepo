import type { MarketingEvent } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { EventMarketingConsentGate } from "../infrastructure/header-marketing-consent.gate.js";
import { type AppLogger, createBaseLogger } from "../lib/logger.js";
import { MarketingEventService } from "./marketing-event.service.js";

const baseEvent: MarketingEvent = {
  name: "AddToWishlist",
  eventId: "evt_1",
  eventTime: 1_700_000_000,
  actionSource: "website",
  userIdOrAnon: { kind: "user", userId: "user-1" },
  consent: { marketing: true, analytics: true, basis: "consent" },
  customData: { lotId: "lot-1" },
};

const mockTx = {} as Parameters<MarketingEventService["stage"]>[1];

describe("MarketingEventService", () => {
  it("skips emit when consent gate denies", async () => {
    const outbox = {
      append: vi.fn(),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn().mockResolvedValue(undefined),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const gate = { isAllowed: () => false };
    const svc = new MarketingEventService(outbox, queue, gate);
    await svc.emit(baseEvent);
    expect(outbox.markSkipped).toHaveBeenCalledWith(baseEvent, "consent_denied");
    expect(outbox.append).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("emit appends and enqueues when allowed", async () => {
    const outbox = {
      append: vi.fn().mockResolvedValue(true),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    await svc.emit(baseEvent);
    expect(outbox.append).toHaveBeenCalledWith(baseEvent);
    expect(queue.enqueue).toHaveBeenCalledWith(baseEvent);
  });

  it("stage appends in transaction without enqueueing", async () => {
    const outbox = {
      append: vi.fn().mockResolvedValue(true),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    await expect(svc.stage(baseEvent, mockTx)).resolves.toBe(true);
    expect(outbox.append).toHaveBeenCalledWith(baseEvent, mockTx);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("stage records skipped when consent gate denies", async () => {
    const outbox = {
      append: vi.fn(),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn().mockResolvedValue(undefined),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const gate = { isAllowed: () => false };
    const svc = new MarketingEventService(outbox, queue, gate);
    await expect(svc.stage(baseEvent, mockTx)).resolves.toBe(false);
    expect(outbox.markSkipped).toHaveBeenCalledWith(baseEvent, "consent_denied", mockTx);
    expect(outbox.append).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("stage returns false when the event id already has a row", async () => {
    const outbox = {
      append: vi.fn().mockResolvedValue(false),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const svc = new MarketingEventService(
      outbox,
      { enqueue: vi.fn() },
      new EventMarketingConsentGate(),
    );
    await expect(svc.stage(baseEvent, mockTx)).resolves.toBe(false);
  });

  it("logs the event name, never the event id, when emit or enqueue fails", async () => {
    const outbox = {
      append: vi.fn().mockRejectedValue(new Error("db")),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
    const error = vi.spyOn(log, "error");
    const queue = { enqueue: vi.fn().mockRejectedValue(new Error("redis")) };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate(), log);
    const event = { ...baseEvent, eventId: "payment_captured_user-secret-id" };
    await svc.emit(event);
    await svc.enqueue(event);
    expect(error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(error.mock.calls)).not.toContain("user-secret-id");
    expect(error.mock.calls[0]?.[0]).toMatchObject({ name: event.name });
  });

  it("emit skips enqueue when append is duplicate", async () => {
    const outbox = {
      append: vi.fn().mockResolvedValue(false),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    await svc.emit(baseEvent);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("enqueue does not push a denied event to the queue", async () => {
    const outbox = {
      append: vi.fn(),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    await svc.enqueue({
      ...baseEvent,
      consent: { marketing: false, analytics: false, basis: "consent" },
    });
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(outbox.append).not.toHaveBeenCalled();
    expect(outbox.markSkipped).not.toHaveBeenCalled();
  });

  it("enqueue logs a denied event at debug level with the event name only", async () => {
    const outbox = {
      append: vi.fn(),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const log = { debug: vi.fn() };
    const svc = new MarketingEventService(
      outbox,
      queue,
      { isAllowed: () => false },
      log as unknown as AppLogger,
    );
    await svc.enqueue(baseEvent);
    expect(log.debug).toHaveBeenCalledTimes(1);
    expect(log.debug.mock.calls[0]?.[0]).toEqual({ name: "AddToWishlist" });
  });

  it("enqueue only pushes to queue", async () => {
    const outbox = {
      append: vi.fn(),
      claim: vi.fn(),
      ack: vi.fn(),
      fail: vi.fn(),
      markSkipped: vi.fn(),
      skipUnsentCarriedFor: vi.fn(),
    };
    const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const svc = new MarketingEventService(outbox, queue, new EventMarketingConsentGate());
    await svc.enqueue(baseEvent);
    expect(queue.enqueue).toHaveBeenCalledWith(baseEvent);
    expect(outbox.append).not.toHaveBeenCalled();
  });
});
