import { describe, expect, it, vi } from "vitest";
import { InMemoryIdempotencyStore } from "../../testing/staff-mutation-guards.js";
import { PayoutNotFoundError } from "../interfaces/payout.js";
import { AdminPayoutSendNowService } from "./admin-payout-send-now.service.js";

const PAYOUT_ID = "payout-1";
const ACTOR = "staff-1";
const OTHER = "staff-2";

const scheduled = {
  id: PAYOUT_ID,
  status: "scheduled",
  legalEntityId: "entity-1",
  netAmount: "480.00",
  currency: "GBP",
  failureReason: null,
  processedAt: null,
};

const oneSale = [{ kind: "sale", amount: "480.00" }];

const readyEntity = {
  stripeConnectAccountId: "acct_1Nabc4821",
  stripeConnectPayoutsEnabled: true,
  stripeConnectRequirementsCurrentlyDue: [],
  stripeConnectRequirementsErrors: [],
  stripeConnectDisabledReason: null,
};

type Options = {
  payout?: Record<string, unknown> | null;
  lines?: Array<{ kind: string; amount: string }>;
  paidOutsideStripe?: boolean;
  entity?: Record<string, unknown> | null;
  transfer?: unknown;
  store?: InMemoryIdempotencyStore;
};

function setup(options: Options = {}) {
  const payout = "payout" in options ? options.payout : scheduled;
  const findById = vi.fn().mockResolvedValue(payout);
  const initiateTransfer = vi.fn().mockImplementation(async () => {
    findById.mockResolvedValue({ ...scheduled, status: "in_transit" });
    return options.transfer ?? { ok: true, stripeTransferId: "tr_1" };
  });
  const publish = vi.fn().mockResolvedValue(undefined);
  const store = options.store ?? new InMemoryIdempotencyStore();
  const users = {
    findById: vi.fn(async (id: string) => ({ id, name: id === ACTOR ? "Priya Shah" : "Sam Reid" })),
  };
  const service = new AdminPayoutSendNowService(
    {
      findById,
      listLines: vi.fn().mockResolvedValue(options.lines ?? oneSale),
      hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(options.paidOutsideStripe ?? false),
    },
    {
      findById: vi.fn().mockResolvedValue("entity" in options ? options.entity : readyEntity),
    } as never,
    { initiateTransfer },
    { publish, withTx: vi.fn() },
    store,
    users as never,
  );
  return { service, initiateTransfer, publish, store, findById };
}

const request = { expectedNetAmount: "480.00" };

function expectNothingSent(setupResult: ReturnType<typeof setup>) {
  expect(setupResult.initiateTransfer).not.toHaveBeenCalled();
  expect(setupResult.publish).not.toHaveBeenCalled();
}

describe("AdminPayoutSendNowService.preview", () => {
  it("opens for one card sale and names the destination by its last four characters", async () => {
    const { service } = setup();

    await expect(service.preview(PAYOUT_ID)).resolves.toEqual({
      eligible: true,
      netAmount: "480.00",
      currency: "GBP",
      destination: "Stripe account ending 4821",
    });
  });

  it("never carries the account id", async () => {
    const { service } = setup();

    expect(JSON.stringify(await service.preview(PAYOUT_ID))).not.toContain("acct_1Nabc");
  });

  it("says why it is closed", async () => {
    const { service } = setup({
      lines: [
        { kind: "sale", amount: "300.00" },
        { kind: "sale", amount: "180.00" },
      ],
    });

    await expect(service.preview(PAYOUT_ID)).resolves.toMatchObject({
      eligible: false,
      code: "several_sales",
    });
  });

  it("refuses a seller with no Stripe account", async () => {
    const { service } = setup({ entity: { ...readyEntity, stripeConnectAccountId: null } });

    await expect(service.preview(PAYOUT_ID)).resolves.toMatchObject({
      eligible: false,
      code: "no_stripe_account",
    });
  });

  it("is not found for an unknown payout", async () => {
    const { service } = setup({ payout: null });

    await expect(service.preview(PAYOUT_ID)).rejects.toThrow(PayoutNotFoundError);
  });
});

describe("AdminPayoutSendNowService.send", () => {
  it("records the request against the actor, then sends the one transfer for the confirmed net", async () => {
    const { service, initiateTransfer, publish } = setup();

    const outcome = await service.send(ACTOR, PAYOUT_ID, { ...request, note: "Cleared today" });

    expect(outcome).toMatchObject({ ok: true, payout: { status: "in_transit" } });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: PAYOUT_ID,
        eventType: "payout.send_now_requested",
        actorUserId: ACTOR,
        payload: expect.objectContaining({ netAmount: "480.00", note: "Cleared today" }),
      }),
    );
    expect(initiateTransfer).toHaveBeenCalledOnce();
    expect(initiateTransfer).toHaveBeenCalledWith(PAYOUT_ID, { expectedNetAmount: "480.00" });
  });

  it("is not found for an unknown payout, and sends nothing", async () => {
    const result = setup({ payout: null });

    await expect(result.service.send(ACTOR, PAYOUT_ID, request)).rejects.toThrow(
      PayoutNotFoundError,
    );
    expectNothingSent(result);
  });

  it.each([
    [
      "a payout that is not scheduled",
      { payout: { ...scheduled, status: "paid" } },
      "not_scheduled",
    ],
    [
      "a payout with several sales",
      {
        lines: [
          { kind: "sale", amount: "300.00" },
          { kind: "sale", amount: "180.00" },
        ],
      },
      "several_sales",
    ],
    [
      "a net at the approval threshold",
      {
        payout: { ...scheduled, netAmount: "10000.00" },
        lines: [{ kind: "sale", amount: "10000.00" }],
      },
      "needs_second_person",
    ],
    ["a sale the buyer paid outside Stripe", { paidOutsideStripe: true }, "paid_outside_stripe"],
    [
      "a positive adjustment",
      {
        payout: { ...scheduled, netAmount: "730.00" },
        lines: [...oneSale, { kind: "adjustment", amount: "250.00" }],
      },
      "adjustment_needs_approval",
    ],
    [
      "a seller whose Stripe set-up is unfinished",
      { entity: { ...readyEntity, stripeConnectPayoutsEnabled: false } },
      "stripe_setup_incomplete",
    ],
  ] as Array<[string, Options, string]>)(
    "refuses %s, and records and sends nothing",
    async (_name, options, code) => {
      const result = setup(options);

      const outcome = await result.service.send(ACTOR, PAYOUT_ID, {
        expectedNetAmount: String(
          (options.payout as { netAmount?: string } | undefined)?.netAmount ?? "480.00",
        ),
      });

      expect(outcome).toMatchObject({ ok: false, reason: code });
      expectNothingSent(result);
    },
  );

  it("allows 9,999.99 and refuses 10,000.00", async () => {
    const below = setup({
      payout: { ...scheduled, netAmount: "9999.99" },
      lines: [{ kind: "sale", amount: "9999.99" }],
    });
    expect(
      await below.service.send(ACTOR, PAYOUT_ID, { expectedNetAmount: "9999.99" }),
    ).toMatchObject({
      ok: true,
    });

    const at = setup({
      payout: { ...scheduled, netAmount: "10000.00" },
      lines: [{ kind: "sale", amount: "10000.00" }],
    });
    expect(
      await at.service.send(ACTOR, PAYOUT_ID, { expectedNetAmount: "10000.00" }),
    ).toMatchObject({
      ok: false,
      reason: "needs_second_person",
    });
    expectNothingSent(at);
  });

  it("refuses when the net is not the one the person confirmed", async () => {
    const result = setup();

    const outcome = await result.service.send(ACTOR, PAYOUT_ID, { expectedNetAmount: "300.00" });

    expect(outcome).toEqual({
      ok: false,
      reason: "figures_changed",
      message: "The figures changed while you were looking. Check the new total and pay again.",
    });
    expectNothingSent(result);
  });

  it("tells a second person who got there first, and sends nothing for them", async () => {
    const store = new InMemoryIdempotencyStore();
    const first = setup({ store });
    const second = setup({ store });
    // The first press holds the claim while its transfer is still running.
    let release: () => void = () => undefined;
    first.initiateTransfer.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, stripeTransferId: "tr_1" });
        }),
    );

    const pending = first.service.send(ACTOR, PAYOUT_ID, request);
    await vi.waitFor(() => expect(first.initiateTransfer).toHaveBeenCalled());
    const outcome = await second.service.send(OTHER, PAYOUT_ID, request);
    release();
    await pending;

    expect(outcome).toEqual({
      ok: false,
      reason: "already_in_flight",
      message: "Already being paid by Priya Shah.",
    });
    expectNothingSent(second);
  });

  it("names the sender to a person who presses just after the payout moved", async () => {
    const store = new InMemoryIdempotencyStore();
    await setup({ store }).service.send(ACTOR, PAYOUT_ID, request);
    const late = setup({ store, payout: { ...scheduled, status: "in_transit" } });

    const outcome = await late.service.send(OTHER, PAYOUT_ID, request);

    expect(outcome).toMatchObject({ ok: false, message: "Already being paid by Priya Shah." });
    expectNothingSent(late);
  });

  it.each([
    ["payout_already_processed", "payout_state_changed"],
    ["payout_changed", "figures_changed"],
    ["paid_outside_stripe", "paid_outside_stripe"],
    ["dispute_awaiting_allocation", "dispute_awaiting_allocation"],
    ["connect_not_ready", "stripe_setup_incomplete"],
    ["no_connect_account", "no_stripe_account"],
    ["transfer_blocked", "transfer_blocked"],
    ["stripe_error", "stripe_error"],
    ["stripe_not_configured", "stripe_not_configured"],
  ])("answers a transfer refused as %s with its own message", async (reason, expected) => {
    const result = setup({ transfer: { ok: false, reason } });

    const outcome = await result.service.send(ACTOR, PAYOUT_ID, request);

    expect(outcome).toMatchObject({ ok: false, reason: expected });
    expect(outcome.ok ? "" : outcome.message.length).toBeGreaterThan(10);
  });

  it("releases the claim after a refusal, so the person can try again", async () => {
    const store = new InMemoryIdempotencyStore();
    const refused = setup({ store, transfer: { ok: false, reason: "stripe_error" } });
    await refused.service.send(ACTOR, PAYOUT_ID, request);

    const retry = setup({ store });
    await expect(retry.service.send(OTHER, PAYOUT_ID, request)).resolves.toMatchObject({
      ok: true,
    });
  });
});
