import type { Database } from "@auction/db";
import { describe, expect, it, vi } from "vitest";
import { transactionRunnerFromDb } from "../../../test/transaction-runner-from-db.js";
import type { IPayoutService } from "../../interfaces/payout.js";
import { ConnectTransferWebhookService } from "./connect-transfer-webhook.service.js";

vi.mock("../../../lib/stripe-processed-event.js", () => ({
  tryClaimProcessedStripeEvent: vi.fn().mockResolvedValue({ claimed: true }),
}));

function makeTransactionDb(inner: Database = {} as Database): Database {
  return {
    transaction: vi.fn(async (fn: (tx: Database) => Promise<unknown>) => fn(inner)),
  } as unknown as Database;
}

describe("ConnectTransferWebhookService", () => {
  it("ignores unsupported event types", async () => {
    const payoutService = {
      reconcileStripeTransfer: vi.fn(),
    } as unknown as IPayoutService;
    const svc = new ConnectTransferWebhookService(
      transactionRunnerFromDb(makeTransactionDb()),
      payoutService,
    );

    const result = await svc.handleTransferEvent({
      id: "evt_1",
      type: "payment_intent.succeeded",
      data: { object: {} },
    } as never);

    expect(result).toEqual({ processed: false });
    expect(payoutService.reconcileStripeTransfer).not.toHaveBeenCalled();
  });

  it("no-ops transfer.updated without reconciling", async () => {
    const reconcileStripeTransfer = vi.fn();
    const payoutService = { reconcileStripeTransfer } as unknown as IPayoutService;
    const svc = new ConnectTransferWebhookService(
      transactionRunnerFromDb(makeTransactionDb()),
      payoutService,
    );

    const result = await svc.handleTransferEvent({
      id: "evt_2",
      type: "transfer.updated",
      data: { object: { id: "tr_1", metadata: {} } },
    } as never);

    expect(result).toEqual({ processed: true });
    expect(reconcileStripeTransfer).not.toHaveBeenCalled();
  });

  describe("transfer.created for a transfer of the one-transfer-per-sale send", () => {
    const created = (metadata: Record<string, string>) =>
      ({
        id: "evt_created",
        type: "transfer.created",
        data: { object: { id: "tr_1", amount: 9_500, created: 1_800_000_000, metadata } },
      }) as never;
    const lineMetadata = { payoutId: "p1", transferKind: "line", disbursementId: "d1" };

    it("is confirmed against its own disbursement and never reconciles the whole payout", async () => {
      const reconcileStripeTransfer = vi.fn();
      const recordTransferCreated = vi.fn().mockResolvedValue({ known: true });
      const svc = new ConnectTransferWebhookService(
        transactionRunnerFromDb(makeTransactionDb()),
        { reconcileStripeTransfer } as unknown as IPayoutService,
        { recordTransferCreated } as never,
      );

      const result = await svc.handleTransferEvent(created(lineMetadata));

      expect(result).toEqual({ processed: true });
      expect(recordTransferCreated).toHaveBeenCalledWith({
        stripeTransferId: "tr_1",
        disbursementId: "d1",
        amountMinor: 9_500,
        occurredAt: new Date(1_800_000_000 * 1000),
      });
      expect(reconcileStripeTransfer).not.toHaveBeenCalled();
    });

    it("fails, rolling back its claim, when no disbursement is known for it, so Stripe sends it again", async () => {
      const reconcileStripeTransfer = vi.fn();
      const svc = new ConnectTransferWebhookService(
        transactionRunnerFromDb(makeTransactionDb()),
        { reconcileStripeTransfer } as unknown as IPayoutService,
        { recordTransferCreated: vi.fn().mockResolvedValue({ known: false }) } as never,
      );

      await expect(svc.handleTransferEvent(created(lineMetadata))).rejects.toThrow(
        "payout_transfer_not_known:tr_1",
      );
      expect(reconcileStripeTransfer).not.toHaveBeenCalled();
    });

    it("fails, and never marks the payout paid, where confirmation is not wired", async () => {
      const reconcileStripeTransfer = vi.fn();
      const svc = new ConnectTransferWebhookService(transactionRunnerFromDb(makeTransactionDb()), {
        reconcileStripeTransfer,
      } as unknown as IPayoutService);

      await expect(svc.handleTransferEvent(created(lineMetadata))).rejects.toThrow(
        "payout_transfer_confirmation_not_configured",
      );
      expect(reconcileStripeTransfer).not.toHaveBeenCalled();
    });

    it("still reconciles a transfer of the single-transfer path as before", async () => {
      const reconcileStripeTransfer = vi.fn().mockResolvedValue({ id: "p1" });
      const recordTransferCreated = vi.fn();
      const svc = new ConnectTransferWebhookService(
        transactionRunnerFromDb(makeTransactionDb()),
        { reconcileStripeTransfer } as unknown as IPayoutService,
        { recordTransferCreated } as never,
      );

      await svc.handleTransferEvent(created({ payoutId: "p1" }));

      expect(reconcileStripeTransfer).toHaveBeenCalledTimes(1);
      expect(recordTransferCreated).not.toHaveBeenCalled();
    });
  });

  describe("transfer.reversed", () => {
    const record = () => vi.fn().mockResolvedValue({ known: true, recorded: 1 });
    const reversedEvent = (transfer: Record<string, unknown>) =>
      ({ id: "evt_rev", type: "transfer.reversed", data: { object: transfer } }) as never;

    it("records every reversal the event lists, by its ID, and reconciles nothing else", async () => {
      const recordTransferReversals = record();
      const reconcileStripeTransfer = vi.fn();
      const svc = new ConnectTransferWebhookService(transactionRunnerFromDb(makeTransactionDb()), {
        recordTransferReversals,
        reconcileStripeTransfer,
      } as unknown as IPayoutService);

      const result = await svc.handleTransferEvent(
        reversedEvent({
          id: "tr_1",
          amount: 500_000,
          amount_reversed: 50_000,
          metadata: { payoutId: "po_1" },
          reversals: {
            has_more: false,
            data: [
              { id: "trr_1", amount: 30_000 },
              { id: "trr_2", amount: 20_000 },
            ],
          },
        }),
      );

      expect(result).toEqual({ processed: true });
      expect(reconcileStripeTransfer).not.toHaveBeenCalled();
      expect(recordTransferReversals).toHaveBeenCalledWith({
        stripeTransferId: "tr_1",
        payoutId: "po_1",
        transferAmountMinor: 500_000,
        reversals: [
          { id: "trr_1", amountMinor: 30_000, requestId: null },
          { id: "trr_2", amountMinor: 20_000, requestId: null },
        ],
        stripeEventId: "evt_rev",
      });
    });

    it("reads the reversals from Stripe when the event lists fewer than were made", async () => {
      const recordTransferReversals = record();
      const listReversals = vi.fn().mockResolvedValue([
        { id: "trr_1", amountMinor: 30_000 },
        { id: "trr_2", amountMinor: 20_000 },
      ]);
      const svc = new ConnectTransferWebhookService(
        transactionRunnerFromDb(makeTransactionDb()),
        { recordTransferReversals } as unknown as IPayoutService,
        undefined,
        listReversals,
      );

      await svc.handleTransferEvent(
        reversedEvent({
          id: "tr_1",
          amount: 500_000,
          amount_reversed: 50_000,
          reversals: { has_more: false, data: [{ id: "trr_2", amount: 20_000 }] },
        }),
      );

      expect(listReversals).toHaveBeenCalledWith("tr_1");
      expect(recordTransferReversals).toHaveBeenCalledWith(
        expect.objectContaining({
          reversals: [
            { id: "trr_1", amountMinor: 30_000 },
            { id: "trr_2", amountMinor: 20_000 },
          ],
        }),
      );
    });

    it("fails, so Stripe sends the event again, when it is incomplete and nothing can read the rest", async () => {
      const recordTransferReversals = record();
      const svc = new ConnectTransferWebhookService(transactionRunnerFromDb(makeTransactionDb()), {
        recordTransferReversals,
      } as unknown as IPayoutService);

      await expect(
        svc.handleTransferEvent(
          reversedEvent({
            id: "tr_1",
            amount: 500_000,
            amount_reversed: 50_000,
            reversals: { has_more: true, data: [{ id: "trr_2", amount: 20_000 }] },
          }),
        ),
      ).rejects.toThrow("transfer_reversals_incomplete:tr_1");
      expect(recordTransferReversals).not.toHaveBeenCalled();
    });

    it("says an unknown transfer was not processed", async () => {
      const svc = new ConnectTransferWebhookService(transactionRunnerFromDb(makeTransactionDb()), {
        recordTransferReversals: vi.fn().mockResolvedValue({ known: false, recorded: 0 }),
      } as unknown as IPayoutService);
      const result = await svc.handleTransferEvent(
        reversedEvent({
          id: "tr_x",
          amount: 100,
          amount_reversed: 100,
          reversals: { has_more: false, data: [{ id: "trr_x", amount: 100 }] },
        }),
      );
      expect(result).toEqual({ processed: false });
    });
  });
});
