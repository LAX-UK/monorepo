import { describe, expect, it, vi } from "vitest";
import {
  drainUnprocessedWebhookEvents,
  processInboundWebhookEvent,
} from "./process-inbound-webhook-event.js";

describe("processInboundWebhookEvent", () => {
  it("no-ops when WEBHOOK_EVENTS_PROCESS is false", async () => {
    const webhookEvents = {
      recoverStaleClaims: vi.fn(),
      tryClaimForProcessing: vi.fn(),
      markProcessed: vi.fn(),
      markFailed: vi.fn(),
    };

    await processInboundWebhookEvent(
      {
        env: { WEBHOOK_EVENTS_PROCESS: false } as never,
        log: { debug: vi.fn(), info: vi.fn() } as never,
        webhookEvents: webhookEvents as never,
      },
      "event-key",
    );

    expect(webhookEvents.tryClaimForProcessing).not.toHaveBeenCalled();
  });

  it("processes xero invoice webhooks via sync port", async () => {
    const syncXeroInvoiceWebhook = vi.fn().mockResolvedValue(undefined);
    const webhookEvents = {
      recoverStaleClaims: vi.fn(),
      tryClaimForProcessing: vi.fn().mockResolvedValue({
        claimed: true,
        row: {
          source: "xero",
          eventKey: "ek-1",
          payload: {
            body: {},
            routing: {
              tenantId: "tenant-1",
              resourceId: "inv-1",
              eventCategory: "INVOICE",
            },
          },
        },
      }),
      markProcessed: vi.fn(),
      markFailed: vi.fn(),
    };

    await processInboundWebhookEvent(
      {
        env: { WEBHOOK_EVENTS_PROCESS: true } as never,
        log: { debug: vi.fn(), info: vi.fn() } as never,
        webhookEvents: webhookEvents as never,
        syncXeroInvoiceWebhook,
      },
      "ek-1",
    );

    expect(syncXeroInvoiceWebhook).toHaveBeenCalledWith({
      tenantId: "tenant-1",
      resourceId: "inv-1",
      eventKey: "ek-1",
    });
    expect(webhookEvents.markProcessed).toHaveBeenCalledWith("ek-1");
  });

  describe("Zoho artwork notices", () => {
    function zohoEvents(routing: Record<string, unknown>) {
      return {
        recoverStaleClaims: vi.fn(),
        tryClaimForProcessing: vi.fn().mockResolvedValue({
          claimed: true,
          row: { source: "zoho_artwork", eventKey: "zk-1", payload: { body: routing, routing } },
        }),
        markProcessed: vi.fn(),
        markFailed: vi.fn(),
      };
    }
    const base = {
      env: { WEBHOOK_EVENTS_PROCESS: true } as never,
      log: { debug: vi.fn(), info: vi.fn() } as never,
    };

    it("hands the Product to the Zoho artwork processor and marks the notice processed", async () => {
      const processZohoArtworkNotice = vi.fn().mockResolvedValue(undefined);
      const webhookEvents = zohoEvents({ productId: "5001234567890" });
      await processInboundWebhookEvent(
        { ...base, webhookEvents: webhookEvents as never, processZohoArtworkNotice },
        "zk-1",
      );
      expect(processZohoArtworkNotice).toHaveBeenCalledWith({
        productId: "5001234567890",
        eventKey: "zk-1",
      });
      expect(webhookEvents.markProcessed).toHaveBeenCalledWith("zk-1");
    });

    it("marks the notice failed and rethrows so the retry and Failed jobs path takes over", async () => {
      const processZohoArtworkNotice = vi.fn().mockRejectedValue(new Error("zoho_crm_http_503"));
      const webhookEvents = zohoEvents({ productId: "5001234567890" });
      await expect(
        processInboundWebhookEvent(
          { ...base, webhookEvents: webhookEvents as never, processZohoArtworkNotice },
          "zk-1",
        ),
      ).rejects.toThrow("zoho_crm_http_503");
      expect(webhookEvents.markFailed).toHaveBeenCalledWith("zk-1", "zoho_crm_http_503");
      expect(webhookEvents.markProcessed).not.toHaveBeenCalled();
    });

    it("fails a notice with no product id", async () => {
      const webhookEvents = zohoEvents({});
      await expect(
        processInboundWebhookEvent(
          { ...base, webhookEvents: webhookEvents as never, processZohoArtworkNotice: vi.fn() },
          "zk-1",
        ),
      ).rejects.toThrow("missing productId");
      expect(webhookEvents.markFailed).toHaveBeenCalled();
    });
  });

  describe("Zoho quality check notices", () => {
    const events = (routing: Record<string, unknown>) => ({
      recoverStaleClaims: vi.fn(),
      tryClaimForProcessing: vi.fn().mockResolvedValue({
        claimed: true,
        row: { source: "zoho_qc", eventKey: "zq-1", payload: { body: routing, routing } },
      }),
      markProcessed: vi.fn(),
      markFailed: vi.fn(),
    });
    const base = {
      env: { WEBHOOK_EVENTS_PROCESS: true } as never,
      log: { debug: vi.fn(), info: vi.fn() } as never,
    };
    const routing = { module: "Framing_Jobs", recordId: "5001234567890", modifiedTime: "t" };

    it("hands the record to the quality check processor", async () => {
      const processZohoQcNotice = vi.fn().mockResolvedValue(undefined);
      const webhookEvents = events(routing);
      await processInboundWebhookEvent(
        { ...base, webhookEvents: webhookEvents as never, processZohoQcNotice },
        "zq-1",
      );
      expect(processZohoQcNotice).toHaveBeenCalledWith(routing);
      expect(webhookEvents.markProcessed).toHaveBeenCalledWith("zq-1");
    });

    it("marks the notice failed and rethrows, so a record staff must look at reaches Failed jobs", async () => {
      const processZohoQcNotice = vi
        .fn()
        .mockRejectedValue(new Error("zoho_qc_attention:unmatched"));
      const webhookEvents = events(routing);
      await expect(
        processInboundWebhookEvent(
          { ...base, webhookEvents: webhookEvents as never, processZohoQcNotice },
          "zq-1",
        ),
      ).rejects.toThrow("zoho_qc_attention:unmatched");
      expect(webhookEvents.markFailed).toHaveBeenCalled();
    });

    it("holds a notice back while the sync is off: not processed, its attempt given back", async () => {
      const off = { ...events(routing), releaseClaim: vi.fn() };
      await processInboundWebhookEvent({ ...base, webhookEvents: off as never }, "zq-1");
      expect(off.markProcessed).not.toHaveBeenCalled();
      expect(off.markFailed).not.toHaveBeenCalled();
      expect(off.releaseClaim).toHaveBeenCalledWith("zq-1");
    });

    it("fails a notice naming no record", async () => {
      const bad = events({ module: "Deals", recordId: "1" });
      await expect(
        processInboundWebhookEvent({ ...base, webhookEvents: bad as never }, "zq-1"),
      ).rejects.toThrow("missing routing");
    });

    it("leaves quality check notices out of the drain while the sync is off, and includes them when on", async () => {
      const listUnprocessedForDrain = vi.fn().mockResolvedValue([]);
      const webhookEvents = { recoverStaleClaims: vi.fn(), listUnprocessedForDrain };
      await drainUnprocessedWebhookEvents({ ...base, webhookEvents: webhookEvents as never });
      expect(listUnprocessedForDrain).toHaveBeenLastCalledWith(25, {
        excludeSources: ["zoho_qc"],
      });
      await drainUnprocessedWebhookEvents({
        ...base,
        webhookEvents: webhookEvents as never,
        processZohoQcNotice: vi.fn(),
      });
      expect(listUnprocessedForDrain).toHaveBeenLastCalledWith(25, { excludeSources: [] });
    });
  });

  describe("Zoho print run notices", () => {
    const events = (routing: Record<string, unknown>) => ({
      recoverStaleClaims: vi.fn(),
      tryClaimForProcessing: vi.fn().mockResolvedValue({
        claimed: true,
        row: {
          source: "zoho_print_product",
          eventKey: "zp-1",
          payload: { body: routing, routing },
        },
      }),
      markProcessed: vi.fn(),
      markFailed: vi.fn(),
      releaseClaim: vi.fn(),
    });
    const base = {
      env: { WEBHOOK_EVENTS_PROCESS: true } as never,
      log: { debug: vi.fn(), info: vi.fn() } as never,
    };
    const routing = { recordId: "4600000000000000201", modifiedTime: "2026-11-23T09:00:00.000Z" };

    it("hands the record and the notice key to the catalogue sync", async () => {
      const processZohoPrintProductNotice = vi.fn().mockResolvedValue(undefined);
      const webhookEvents = events(routing);
      await processInboundWebhookEvent(
        { ...base, webhookEvents: webhookEvents as never, processZohoPrintProductNotice },
        "zp-1",
      );
      expect(processZohoPrintProductNotice).toHaveBeenCalledWith({
        recordId: "4600000000000000201",
        eventKey: "zp-1",
      });
      expect(webhookEvents.markProcessed).toHaveBeenCalledWith("zp-1");
    });

    it("fails a notice naming no record", async () => {
      const bad = events({ modifiedTime: "2026-11-23T09:00:00.000Z" });
      await expect(
        processInboundWebhookEvent(
          { ...base, webhookEvents: bad as never, processZohoPrintProductNotice: vi.fn() },
          "zp-1",
        ),
      ).rejects.toThrow("missing recordId");
    });

    it("holds a notice back, not processed, where no catalogue sync is wired", async () => {
      const webhookEvents = events(routing);
      await processInboundWebhookEvent({ ...base, webhookEvents: webhookEvents as never }, "zp-1");
      expect(webhookEvents.markProcessed).not.toHaveBeenCalled();
      expect(webhookEvents.releaseClaim).toHaveBeenCalledWith("zp-1");
    });
  });

  describe("Zoho Books notices", () => {
    function booksEvents(routing: Record<string, unknown>) {
      return {
        recoverStaleClaims: vi.fn(),
        tryClaimForProcessing: vi.fn().mockResolvedValue({
          claimed: true,
          row: { source: "zoho_books", eventKey: "zb-1", payload: { body: routing, routing } },
        }),
        markProcessed: vi.fn(),
        markFailed: vi.fn(),
      };
    }
    const base = {
      env: { WEBHOOK_EVENTS_PROCESS: true } as never,
      log: { debug: vi.fn(), info: vi.fn() } as never,
    };
    const routing = { organizationId: "20091234567", module: "invoice", entityId: "5000000000123" };

    it("passes only Books' ids on, to read the document again, and marks the notice processed", async () => {
      const processZohoBooksNotice = vi.fn().mockResolvedValue(undefined);
      const webhookEvents = booksEvents({ ...routing, total: 1, status: "paid" });
      await processInboundWebhookEvent(
        { ...base, webhookEvents: webhookEvents as never, processZohoBooksNotice },
        "zb-1",
      );
      expect(processZohoBooksNotice).toHaveBeenCalledWith({ ...routing, eventKey: "zb-1" });
      expect(webhookEvents.markProcessed).toHaveBeenCalledWith("zb-1");
    });

    it("marks the notice processed with nothing read while Books is not configured", async () => {
      const webhookEvents = booksEvents(routing);
      await processInboundWebhookEvent({ ...base, webhookEvents: webhookEvents as never }, "zb-1");
      expect(webhookEvents.markProcessed).toHaveBeenCalledWith("zb-1");
    });

    it("fails a notice whose routing is not Books' ids", async () => {
      const webhookEvents = booksEvents({ ...routing, module: "contact" });
      await expect(
        processInboundWebhookEvent(
          { ...base, webhookEvents: webhookEvents as never, processZohoBooksNotice: vi.fn() },
          "zb-1",
        ),
      ).rejects.toThrow("zoho books notice missing routing");
      expect(webhookEvents.markFailed).toHaveBeenCalled();
    });
  });
});
