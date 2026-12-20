import type { Database } from "@auction/db";
import { shopDispute, shopPayoutLedger } from "@auction/db/schema";
import { describe, expect, it, vi } from "vitest";
import {
  type StripeDisputeWebhookInput,
  recordStripeDisputeForOrder,
} from "./stripe-dispute.handler.js";

const publishedEvents = vi.hoisted(() => [] as Array<{ eventType: string; payload: unknown }>);

vi.mock("../../shop-domain-event-publisher.js", () => ({
  createShopDomainEventPublisher: () => ({
    insertInTransaction: vi.fn(
      async (_tx: unknown, event: { eventType: string; payload: unknown }) => {
        publishedEvents.push({ eventType: event.eventType, payload: event.payload });
      },
    ),
  }),
}));

const voided = vi.hoisted(() => [] as Array<{ payoutIds: readonly string[]; reason: string }>);
const locked = vi.hoisted(() => [] as string[]);

vi.mock("../../refund-adjustments.js", () => ({
  lockOrderPayouts: vi.fn(async (_db: unknown, orderId: string) => {
    locked.push(orderId);
    return [];
  }),
  voidOpenAdjustmentsForPayouts: vi.fn(
    async (_db: unknown, payoutIds: readonly string[], reason: string) => {
      voided.push({ payoutIds, reason });
      return 0;
    },
  ),
}));

type LedgerUpdate = { set: Record<string, unknown> };

/**
 * A transaction double: `claimed` decides whether the event id is new, `existingStatus` is the
 * stored dispute row (null for a first sighting), and the ledger updates are recorded.
 */
function createDb(options: { claimed: boolean; existingStatus: string | null }) {
  const ledgerUpdates: LedgerUpdate[] = [];
  const disputeWrites: Array<Record<string, unknown>> = [];

  const tx = {
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((row: Record<string, unknown>) => {
        if (table === shopDispute) {
          disputeWrites.push(row);
          return {
            onConflictDoUpdate: vi.fn(() => ({
              returning: vi.fn(async () =>
                options.existingStatus === null || options.existingStatus === "opened"
                  ? [{ id: "dispute-1" }]
                  : [],
              ),
            })),
          };
        }
        return {
          onConflictDoNothing: vi.fn(() => ({
            returning: vi.fn(async () => (options.claimed ? [{ eventId: "evt" }] : [])),
          })),
        };
      }),
    })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({ where: vi.fn(async () => [{ id: "line-1" }]) })),
    })),
    update: vi.fn((table: unknown) => ({
      set: vi.fn((set: Record<string, unknown>) => ({
        where: vi.fn(() => {
          if (table === shopPayoutLedger) ledgerUpdates.push({ set });
          const done = Promise.resolve(undefined);
          return Object.assign(done, {
            returning: vi.fn(async () => (set.status === "cancelled" ? [{ id: "payout-1" }] : [])),
          });
        }),
      })),
    })),
  };

  const db = { transaction: async (fn: (t: unknown) => unknown) => fn(tx) } as unknown as Database;
  return { db, ledgerUpdates, disputeWrites };
}

const baseInput: StripeDisputeWebhookInput = {
  eventId: "evt_1",
  stripeDisputeId: "dp_1",
  paymentIntentId: "pi_1",
  amountPence: 1000,
  status: "closed",
};

const options = { domainEventMode: "outbox" } as never;

async function run(
  input: Partial<StripeDisputeWebhookInput>,
  state: { claimed?: boolean; existingStatus?: string | null } = {},
) {
  publishedEvents.length = 0;
  voided.length = 0;
  locked.length = 0;
  const { db, ledgerUpdates, disputeWrites } = createDb({
    claimed: state.claimed ?? true,
    existingStatus: state.existingStatus ?? "opened",
  });
  const outcome = await recordStripeDisputeForOrder(
    db,
    { orderId: "order-1" },
    { ...baseInput, ...input },
    options,
  );
  return { outcome, ledgerUpdates, disputeWrites };
}

describe("recordStripeDisputeForOrder", () => {
  it.each(["won", "withdrawn"] as const)("lifts the dispute block when closed as %s", async (o) => {
    const { outcome, ledgerUpdates, disputeWrites } = await run({ outcome: o });
    expect(outcome).toBe("processed");
    expect(ledgerUpdates).toEqual([{ set: { blockedReason: null } }]);
    // The payout guard releases money only for a row that is not `opened`.
    expect(disputeWrites[0]?.status).toBe(o === "won" ? "won" : "closed");
    expect(publishedEvents[0]).toMatchObject({
      eventType: "shop.dispute.closed",
      payload: { outcome: o },
    });
  });

  it("claws back when lost", async () => {
    const { ledgerUpdates, disputeWrites } = await run({ outcome: "lost" });
    expect(disputeWrites[0]?.status).toBe("lost");
    expect(ledgerUpdates.map((u) => u.set.blockedReason)).toEqual(["clawback", "dispute_lost"]);
    // Refund reviews still open on the order are closed with it.
    expect(voided).toEqual([{ payoutIds: ["payout-1"], reason: "dispute_lost" }]);
    // The order's payouts are locked before any is changed.
    expect(locked).toEqual(["order-1"]);
  });

  it.each(["won", "withdrawn", "review"] as const)(
    "leaves refund reviews open when the dispute closes as %s",
    async (o) => {
      await run({ outcome: o });
      expect(voided).toEqual([]);
    },
  );

  it.each([["review"], [undefined]] as const)(
    "keeps the row opened, so the payout guard still holds, when closed with outcome %s",
    async (o) => {
      const { outcome, ledgerUpdates, disputeWrites } = await run(o ? { outcome: o } : {});
      expect(outcome).toBe("processed");
      expect(ledgerUpdates).toEqual([]);
      expect(disputeWrites[0]?.status).toBe("opened");
      expect(disputeWrites[0]?.closedAt).toBeInstanceOf(Date);
      expect(publishedEvents[0]).toMatchObject({
        eventType: "shop.dispute.closed",
        payload: { outcome: "review" },
      });
    },
  );

  it("blocks the payout when a dispute opens", async () => {
    const { ledgerUpdates, disputeWrites } = await run({ status: "opened" });
    expect(disputeWrites[0]?.status).toBe("opened");
    expect(ledgerUpdates).toEqual([{ set: { blockedReason: "dispute" } }]);
  });

  it("does nothing on a replayed event id", async () => {
    const { outcome, ledgerUpdates, disputeWrites } = await run(
      { outcome: "withdrawn" },
      { claimed: false },
    );
    expect(outcome).toBe("duplicate");
    expect(ledgerUpdates).toEqual([]);
    expect(disputeWrites).toEqual([]);
  });

  it.each(["closed", "won", "lost"])(
    "ignores a late event for a dispute already %s, so it is not blocked again",
    async (existingStatus) => {
      const { outcome, ledgerUpdates } = await run(
        { status: "opened", eventId: "evt_late" },
        { existingStatus },
      );
      expect(outcome).toBe("ignored");
      expect(ledgerUpdates).toEqual([]);
      expect(publishedEvents).toEqual([]);
    },
  );
});
