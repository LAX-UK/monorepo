import { describe, expect, it, vi } from "vitest";
import {
  type ZohoArtworkNoticeModifiedTimeMode,
  ZohoArtworkNoticeService,
} from "./zoho-artwork-notice.service.js";

const SECRET = "zoho-notice-secret-0123456789-abcdef"; // gitleaks:allow
const NOW = new Date("2026-11-03T10:00:30.000Z");

function setup(
  options: {
    secret?: string | undefined;
    enqueueFails?: boolean;
    modifiedTimeMode?: ZohoArtworkNoticeModifiedTimeMode;
  } = {},
) {
  const stored = new Map<string, unknown>();
  const webhookEvents = {
    tryClaimEvent: vi.fn(async (input: { eventKey: string; payload: unknown }) => {
      if (stored.has(input.eventKey)) return { claimed: false };
      stored.set(input.eventKey, input.payload);
      return { claimed: true };
    }),
  };
  const producer = {
    enqueue: vi.fn(async () => {
      if (options.enqueueFails) throw new Error("redis down");
    }),
  };
  const log = { warn: vi.fn() };
  const service = new ZohoArtworkNoticeService(
    "secret" in options ? options.secret : SECRET,
    webhookEvents as never,
    producer,
    { modifiedTimeMode: options.modifiedTimeMode ?? "required", log, now: () => NOW },
  );
  return { service, webhookEvents, producer, stored, log };
}

const body = (value: unknown) => JSON.stringify(value);
/** A notice as the workflow sends it: the Product and when it changed. */
const notice = (productId: unknown = "5001234567890", modifiedTime = "2026-11-03T09:59:00Z") =>
  body({ productId, modifiedTime });

describe("ZohoArtworkNoticeService", () => {
  it("answers 503 and stores nothing when no secret is configured", async () => {
    const { service, webhookEvents } = setup({ secret: undefined });
    const res = await service.handle(SECRET, notice());
    expect(res.status).toBe(503);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("rejects a missing or wrong secret before reading the body", async () => {
    const { service, webhookEvents } = setup();
    expect((await service.handle(undefined, notice())).status).toBe(401);
    expect((await service.handle("wrong", notice())).status).toBe(401);
    expect((await service.handle(`${SECRET}x`, notice())).status).toBe(401);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "nope"],
    ["no product id", body({ modifiedTime: "2026-11-03T10:00:00Z" })],
    ["a product id that is not a Zoho id", notice("abc' or 1=1")],
    ["a JSON array", body([1, 2])],
    ["no modified time", body({ productId: "5001234567890" })],
    ["a modified time that is not a time", notice("5001234567890", "yesterday")],
    // NOW is 10:00:30; five minutes of clock skew are allowed, more is a future time.
    ["a modified time in the future", notice("5001234567890", "2026-11-03T10:06:00Z")],
  ])("rejects %s with 400", async (_label, raw) => {
    const { service, webhookEvents } = setup();
    expect((await service.handle(SECRET, raw)).status).toBe(400);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("stores the notice and queues it once", async () => {
    const { service, webhookEvents, producer } = setup();
    const res = await service.handle(
      SECRET,
      body({ productId: "5001234567890", modifiedTime: "2026-11-03T09:59:00+00:00" }),
    );
    expect(res.status).toBe(202);
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "zoho_artwork",
        payload: {
          body: { productId: "5001234567890", modifiedTime: "2026-11-03T09:59:00.000Z" },
          routing: { productId: "5001234567890", modifiedTime: "2026-11-03T09:59:00.000Z" },
        },
      }),
    );
    expect(producer.enqueue).toHaveBeenCalledTimes(1);
  });

  it("treats the same product and modified time as one notice, however Zoho spells the time", async () => {
    const { service, producer, stored } = setup();
    await service.handle(
      SECRET,
      body({ productId: "5001234567890", modifiedTime: "2026-11-03T10:59:00+01:00" }),
    );
    const again = await service.handle(
      SECRET,
      body({ productId: "5001234567890", modifiedTime: "2026-11-03T09:59:00Z" }),
    );
    expect(again.status).toBe(202);
    expect(stored.size).toBe(1);
    expect(producer.enqueue).toHaveBeenCalledTimes(1);
  });

  it("keeps notices for different modified times apart", async () => {
    const { service, producer, stored } = setup();
    await service.handle(
      SECRET,
      body({ productId: "5001234567890", modifiedTime: "2026-11-03T09:59:00Z" }),
    );
    await service.handle(
      SECRET,
      body({ productId: "5001234567890", modifiedTime: "2026-11-03T10:05:00Z" }),
    );
    expect(stored.size).toBe(2);
    expect(producer.enqueue).toHaveBeenCalledTimes(2);
  });

  it("keeps two saves in the same minute apart, because the modified time is required", async () => {
    const { service, stored } = setup();
    await service.handle(SECRET, notice("5001234567890", "2026-11-03T09:59:05Z"));
    await service.handle(SECRET, notice("5001234567890", "2026-11-03T09:59:40Z"));
    expect(stored.size).toBe(2);
  });

  it("accepts a modified time a little ahead of the API's clock (skew)", async () => {
    const { service } = setup();
    expect(
      (await service.handle(SECRET, notice("5001234567890", "2026-11-03T10:04:00Z"))).status,
    ).toBe(202);
  });

  it("accepts a numeric product id", async () => {
    const { service, webhookEvents } = setup();
    expect((await service.handle(SECRET, notice(5001234567890))).status).toBe(202);
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalled();
  });

  describe("while a missing modifiedTime is accepted (transition)", () => {
    it("stores the notice without it under the per-minute key, and logs a warning", async () => {
      const { service, webhookEvents, producer, stored, log } = setup({
        modifiedTimeMode: "accept_missing",
      });
      const res = await service.handle(SECRET, body({ productId: "5001234567890" }));
      expect(res.status).toBe(202);
      expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: {
            body: { productId: "5001234567890" },
            routing: { productId: "5001234567890" },
          },
        }),
      );
      expect(producer.enqueue).toHaveBeenCalledTimes(1);
      expect(log.warn).toHaveBeenCalledWith(
        { alert: "zoho_artwork_notice_missing_modified_time", productId: "5001234567890" },
        expect.any(String),
      );
      // A second notice in the same minute is the same notice.
      await service.handle(SECRET, body({ productId: "5001234567890" }));
      expect(stored.size).toBe(1);
    });

    it("never logs the secret or the body", async () => {
      const { service, log } = setup({ modifiedTimeMode: "accept_missing" });
      await service.handle(SECRET, body({ productId: "5001234567890", note: "private" }));
      const logged = JSON.stringify(log.warn.mock.calls);
      expect(logged).not.toContain(SECRET);
      expect(logged).not.toContain("private");
    });

    it.each([
      ["a modified time that is not a time", notice("5001234567890", "yesterday")],
      ["a modified time in the future", notice("5001234567890", "2026-11-03T10:06:00Z")],
      ["a modified time that is not text", body({ productId: "5001234567890", modifiedTime: 5 })],
    ])("still rejects %s with 400", async (_label, raw) => {
      const { service, webhookEvents } = setup({ modifiedTimeMode: "accept_missing" });
      expect((await service.handle(SECRET, raw)).status).toBe(400);
      expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
    });

    it("does not warn when the modified time is there", async () => {
      const { service, log } = setup({ modifiedTimeMode: "accept_missing" });
      expect((await service.handle(SECRET, notice())).status).toBe(202);
      expect(log.warn).not.toHaveBeenCalled();
    });
  });

  it("still answers 202 when queuing fails, because the notice is stored for the drain", async () => {
    const { service, stored } = setup({ enqueueFails: true });
    const res = await service.handle(SECRET, notice());
    expect(res.status).toBe(202);
    expect(stored.size).toBe(1);
  });
});
