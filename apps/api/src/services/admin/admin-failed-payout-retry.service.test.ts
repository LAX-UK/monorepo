import { describe, expect, it, vi } from "vitest";
import { PayoutNotFoundError, PayoutStatusTransitionError } from "../interfaces/payout.js";

import { AdminFailedPayoutRetryService } from "./admin-failed-payout-retry.service.js";

const failed = {
  id: "payout-1",
  status: "failed",
  legalEntityId: "entity-1",
  netAmount: "480.00",
  currency: "GBP",
  failureReason: "stripe_transfer_failed: account_closed - Account closed",
  processedAt: new Date("2026-11-08T10:00:00Z"),
};
const AFTER_COOL_OFF = new Date("2026-11-08T10:05:00Z");

function setup(
  options: { found?: unknown; transfer?: unknown; now?: Date; perLine?: boolean } = {},
) {
  const findById = vi
    .fn()
    .mockResolvedValueOnce("found" in options ? options.found : failed)
    .mockResolvedValue({ ...failed, status: "in_transit" });
  const initiateTransfer = vi
    .fn()
    .mockResolvedValue(options.transfer ?? { ok: true, stripeTransferId: "tr_1" });
  const publish = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ ok: true });
  const log = { info: vi.fn(), error: vi.fn() };
  const service = new AdminFailedPayoutRetryService(
    { findById, hasLineTransfers: vi.fn().mockResolvedValue(options.perLine ?? false) } as never,
    { initiateTransfer },
    { publish, withTx: vi.fn() },
    { request },
    () => options.now ?? AFTER_COOL_OFF,
    log,
  );
  return { service, initiateTransfer, publish, request, log };
}

const REASON = "Seller fixed their bank details";

describe("AdminFailedPayoutRetryService", () => {
  it("skips a blocked payout: staff retry never sends a transfer for it", async () => {
    const { service, initiateTransfer, publish } = setup({
      found: { ...failed, status: "transfer_blocked" },
    });

    await expect(service.retry("staff-1", "payout-1", REASON)).rejects.toThrow(
      PayoutStatusTransitionError,
    );

    expect(initiateTransfer).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it("records the request against the actor, then sends the transfer again", async () => {
    const { service, initiateTransfer, publish } = setup();

    const outcome = await service.retry("staff-1", "payout-1", REASON);

    expect(outcome).toMatchObject({ ok: true, payout: { status: "in_transit" } });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: "payout-1",
        eventType: "payout.transfer_retry_requested",
        actorUserId: "staff-1",
        payload: expect.objectContaining({ reason: REASON }),
      }),
    );
    expect(initiateTransfer).toHaveBeenCalledWith("payout-1", { retryFailed: true });
    expect(publish.mock.invocationCallOrder[0]).toBeLessThan(
      initiateTransfer.mock.invocationCallOrder[0] as number,
    );
  });

  describe("cool-off after a failure", () => {
    const tooSoon = {
      ok: false,
      reason: "retry_too_soon",
      message: "Wait a few minutes: Stripe may still be finishing the last attempt",
    };

    it("refuses a retry one second inside five minutes, recording and sending nothing", async () => {
      const { service, initiateTransfer, publish } = setup({
        now: new Date("2026-11-08T10:04:59Z"),
      });

      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toEqual(tooSoon);
      expect(publish).not.toHaveBeenCalled();
      expect(initiateTransfer).not.toHaveBeenCalled();
    });

    it("refuses a retry made the moment the payout failed", async () => {
      const { service, initiateTransfer } = setup({ now: failed.processedAt });
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toEqual(tooSoon);
      expect(initiateTransfer).not.toHaveBeenCalled();
    });

    it("allows a retry at exactly five minutes", async () => {
      const { service, initiateTransfer } = setup({ now: AFTER_COOL_OFF });
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toMatchObject({
        ok: true,
      });
      expect(initiateTransfer).toHaveBeenCalledTimes(1);
    });

    it("does not delay a failed payout that has no processing time", async () => {
      const { service, initiateTransfer } = setup({ found: { ...failed, processedAt: null } });
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toMatchObject({
        ok: true,
      });
      expect(initiateTransfer).toHaveBeenCalledTimes(1);
    });
  });

  describe("a payout paid one transfer per sale", () => {
    it("sends only what is left through the send service, never the whole net again", async () => {
      const { service, initiateTransfer, request } = setup({ perLine: true });

      const outcome = await service.retry("staff-1", "payout-1", REASON);

      expect(outcome).toMatchObject({ ok: true });
      expect(request).toHaveBeenCalledWith({
        payoutId: "payout-1",
        actorUserId: "staff-1",
        retry: true,
        expectedNetAmount: failed.netAmount,
        note: expect.any(String),
      });
      expect(initiateTransfer).not.toHaveBeenCalled();
    });

    it("retries a payout still sending whose send stopped, through the send, with no cool-off", async () => {
      const { service, request, initiateTransfer } = setup({
        found: { ...failed, status: "sending", processedAt: null },
        perLine: true,
        now: new Date("2026-11-08T10:00:01Z"),
      });

      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toMatchObject({
        ok: true,
      });

      expect(request).toHaveBeenCalledWith({
        payoutId: "payout-1",
        actorUserId: "staff-1",
        retry: true,
        expectedNetAmount: "480.00",
        note: expect.any(String),
      });
      expect(initiateTransfer).not.toHaveBeenCalled();
    });

    it("sends a payout that failed before any transfer was written through the send service too", async () => {
      // A refused figure, no account or nothing to pay fails the payout with no transfer row at all.
      const { service, initiateTransfer, request } = setup({ perLine: true });
      await service.retry("staff-1", "payout-1", REASON);
      expect(request).toHaveBeenCalledOnce();
      expect(initiateTransfer).not.toHaveBeenCalled();
    });

    it("still uses the single transfer for a payout from before the send, or with a legacy transfer", async () => {
      const { service, initiateTransfer, request } = setup();
      await service.retry("staff-1", "payout-1", REASON);
      expect(initiateTransfer).toHaveBeenCalledTimes(1);
      expect(request).not.toHaveBeenCalled();
    });

    it("returns why the send service turned the retry away, records no retry, and logs the refusal", async () => {
      const { service, request, publish, log } = setup({ perLine: true });
      request.mockResolvedValueOnce({ ok: false, reason: "guard_refused", message: "In flight" });
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toEqual({
        ok: false,
        reason: "guard_refused",
        message: "In flight",
      });
      expect(publish).not.toHaveBeenCalled();
      expect(log.info).toHaveBeenCalledWith(
        expect.objectContaining({ payoutId: "payout-1", refusal: "guard_refused" }),
        "payout_transfer_retry_refused",
      );
    });

    it("records the retry request only after the send has accepted it, with where the payout stood", async () => {
      const { service, request, publish } = setup({
        found: {
          ...failed,
          status: "sending",
          processedAt: null,
          sendNeedsAttentionAt: new Date("2026-12-08T10:00:00Z"),
        },
        perLine: true,
      });
      await service.retry("staff-1", "payout-1", REASON);
      expect(publish).toHaveBeenCalledTimes(1);
      expect(publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "payout.transfer_retry_requested",
          payload: expect.objectContaining({
            previousStatus: "sending",
            sendNeedsAttentionSince: "2026-12-08T10:00:00.000Z",
            reason: REASON,
          }),
        }),
      );
      expect(request.mock.invocationCallOrder[0]).toBeLessThan(
        publish.mock.invocationCallOrder[0] as number,
      );
    });

    it("still answers that the retry was accepted when recording it fails", async () => {
      const { service, publish, log } = setup({ perLine: true });
      publish.mockRejectedValueOnce(new Error("outbox down"));
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toMatchObject({
        ok: true,
      });
      expect(log.error).toHaveBeenCalled();
    });

    it("never sends a payout still sending that has no line transfer record through the single transfer", async () => {
      const { service, initiateTransfer, publish } = setup({
        found: { ...failed, status: "sending", processedAt: null },
      });
      await expect(service.retry("staff-1", "payout-1", REASON)).rejects.toMatchObject({
        code: "payout_state_changed",
      });
      expect(initiateTransfer).not.toHaveBeenCalled();
      expect(publish).not.toHaveBeenCalled();
    });

    it("answers at once with the payout as it now stands: the worker sends it", async () => {
      const { service } = setup({ perLine: true });
      await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toMatchObject({
        ok: true,
        payout: { status: "in_transit" },
      });
    });
  });

  it("refuses a payout that is not failed, without recording or sending", async () => {
    const { service, initiateTransfer, publish } = setup({
      found: { ...failed, status: "in_transit" },
    });

    await expect(service.retry("staff-1", "payout-1", REASON)).rejects.toMatchObject({
      code: "payout_not_failed",
    });
    expect(publish).not.toHaveBeenCalled();
    expect(initiateTransfer).not.toHaveBeenCalled();
  });

  it("reports an unknown payout", async () => {
    const { service } = setup({ found: null });
    await expect(service.retry("staff-1", "nope", REASON)).rejects.toBeInstanceOf(
      PayoutNotFoundError,
    );
  });

  it("returns why the transfer could not start", async () => {
    const { service } = setup({
      transfer: { ok: false, reason: "stripe_error", stripeErrorMessage: "Account closed" },
    });

    await expect(service.retry("staff-1", "payout-1", REASON)).resolves.toEqual({
      ok: false,
      reason: "stripe_error",
      stripeErrorMessage: "Account closed",
    });
  });

  it("reports a payout another writer moved first as a state change", async () => {
    const { service } = setup({ transfer: { ok: false, reason: "payout_already_processed" } });

    await expect(service.retry("staff-1", "payout-1", REASON)).rejects.toBeInstanceOf(
      PayoutStatusTransitionError,
    );
  });
});
