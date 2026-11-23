import { describe, expect, it, vi } from "vitest";
import { ZohoPrintProductNoticeService } from "./zoho-print-product-notice.service.js";

const SECRET = "zoho-print-notice-secret-0123456789-abcdef"; // gitleaks:allow
const NOW = new Date("2026-11-23T10:00:30.000Z");

function setup(options: { secret?: string | undefined; enqueueFails?: boolean } = {}) {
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
  const service = new ZohoPrintProductNoticeService(
    "secret" in options ? options.secret : SECRET,
    webhookEvents as never,
    producer,
    () => NOW,
  );
  return { service, webhookEvents, producer, stored };
}

const notice = (
  recordId: unknown = "7001234567890",
  modifiedTime: unknown = "2026-11-23T09:59:00Z",
) => JSON.stringify({ recordId, modifiedTime });

describe("ZohoPrintProductNoticeService", () => {
  it("answers 503 and stores nothing when its secret is not configured", async () => {
    const { service, webhookEvents } = setup({ secret: undefined });
    expect((await service.handle(SECRET, notice())).status).toBe(503);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("rejects a missing or wrong secret before reading the body", async () => {
    const { service, webhookEvents } = setup();
    expect((await service.handle(undefined, notice())).status).toBe(401);
    expect((await service.handle("zoho-notice-secret-0123456789-abcdef", notice())).status).toBe(
      401,
    );
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "nope"],
    ["a JSON array", "[1,2]"],
    ["no record id", JSON.stringify({ modifiedTime: "2026-11-23T09:59:00Z" })],
    ["a record id that is not a Zoho id", notice("1 or 1=1")],
    ["no modified time", JSON.stringify({ recordId: "7001234567890" })],
    ["a modified time that is not a time", notice("7001234567890", "soon")],
    ["a modified time in the future", notice("7001234567890", "2026-11-23T10:06:00Z")],
  ])("rejects %s with 400 and stores nothing", async (_label, raw) => {
    const { service, webhookEvents } = setup();
    expect((await service.handle(SECRET, raw)).status).toBe(400);
    expect(webhookEvents.tryClaimEvent).not.toHaveBeenCalled();
  });

  it("stores the notice under its own source and queues it once", async () => {
    const { service, webhookEvents, producer } = setup();
    const res = await service.handle(SECRET, notice("7001234567890", "2026-11-23T10:59:00+01:00"));
    expect(res).toEqual({ status: 202, body: null });
    expect(webhookEvents.tryClaimEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "zoho_print_product",
        payload: {
          body: { recordId: "7001234567890", modifiedTime: "2026-11-23T09:59:00.000Z" },
          routing: { recordId: "7001234567890", modifiedTime: "2026-11-23T09:59:00.000Z" },
        },
      }),
    );
    expect(producer.enqueue).toHaveBeenCalledTimes(1);
  });

  it("stores a retried delivery once and two saves in the same minute twice", async () => {
    const { service, stored, producer } = setup();
    await service.handle(SECRET, notice("7001234567890", "2026-11-23T09:59:05Z"));
    await service.handle(SECRET, notice("7001234567890", "2026-11-23T09:59:05.000Z"));
    expect(stored.size).toBe(1);
    await service.handle(SECRET, notice("7001234567890", "2026-11-23T09:59:40Z"));
    expect(stored.size).toBe(2);
    expect(producer.enqueue).toHaveBeenCalledTimes(2);
  });

  it("accepts a numeric record id", async () => {
    const { service } = setup();
    expect((await service.handle(SECRET, notice(7001234567890))).status).toBe(202);
  });

  it("still answers 202 when queuing fails, because the notice is stored for the drain", async () => {
    const { service, stored } = setup({ enqueueFails: true });
    expect((await service.handle(SECRET, notice())).status).toBe(202);
    expect(stored.size).toBe(1);
  });
});
