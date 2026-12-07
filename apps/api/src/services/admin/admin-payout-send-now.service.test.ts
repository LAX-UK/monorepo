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

const oneSale = [{ kind: "sale", amount: "480.00", paymentId: "pay-1" }];

const readyEntity = {
  stripeConnectAccountId: "acct_1Nabc4821",
  stripeConnectPayoutsEnabled: true,
  stripeConnectRequirementsCurrentlyDue: [],
  stripeConnectRequirementsErrors: [],
  stripeConnectDisabledReason: null,
};

type Line = { id?: string; kind: string; amount: string; paymentId: string | null };

type Options = {
  payout?: Record<string, unknown> | null;
  lines?: Line[];
  paidOutsideStripe?: boolean;
  entity?: Record<string, unknown> | null;
  /** What the send service answers to the press. */
  requested?: unknown;
  /** How the send ends. */
  execution?: unknown;
  /** The payout as read back once it has been sent. */
  after?: Record<string, unknown>;
  approved?: string[];
  store?: InMemoryIdempotencyStore;
};

function setup(options: Options = {}) {
  const payout = "payout" in options ? options.payout : scheduled;
  const findById = vi.fn().mockResolvedValue(payout);
  const request = vi.fn().mockImplementation(async () => {
    const result = (options.requested ?? { ok: true, payout: scheduled }) as { ok: boolean };
    // Only a press that was accepted moves the payout on.
    if (result.ok)
      findById.mockResolvedValue(options.after ?? { ...scheduled, status: "in_transit" });
    return result;
  });
  const execute = vi
    .fn()
    .mockResolvedValue(options.execution ?? { state: "settled", message: "£480.00 sent" });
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
    { request, execute } as never,
    { publish, withTx: vi.fn() },
    store,
    users as never,
    { listApprovedLineIds: vi.fn().mockResolvedValue(new Set(options.approved ?? [])) },
  );
  return { service, request, execute, publish, store, findById };
}

const press = { expectedNetAmount: "480.00" };

function expectNothingSent(result: ReturnType<typeof setup>) {
  expect(result.request).not.toHaveBeenCalled();
  expect(result.execute).not.toHaveBeenCalled();
  expect(result.publish).not.toHaveBeenCalled();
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

  it("opens for a payout with several sales: each is paid by its own transfer", async () => {
    const { service } = setup({
      lines: [
        { kind: "sale", amount: "300.00", paymentId: "pay-1" },
        { kind: "sale", amount: "180.00", paymentId: "pay-2" },
      ],
    });

    await expect(service.preview(PAYOUT_ID)).resolves.toMatchObject({ eligible: true });
  });

  it("opens for a positive adjustment a second person approved, and not before", async () => {
    const lines = [
      ...oneSale,
      { id: "adj-1", kind: "adjustment", amount: "250.00", paymentId: null },
    ];
    const payout = { ...scheduled, netAmount: "730.00" };

    await expect(
      setup({ payout, lines, approved: ["adj-1"] }).service.preview(PAYOUT_ID),
    ).resolves.toMatchObject({ eligible: true });
    await expect(setup({ payout, lines }).service.preview(PAYOUT_ID)).resolves.toMatchObject({
      eligible: false,
      code: "adjustment_needs_approval",
    });
  });

  it("never carries the account id", async () => {
    const { service } = setup();

    expect(JSON.stringify(await service.preview(PAYOUT_ID))).not.toContain("acct_1Nabc");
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
  it("records the request against the actor, presses pay with the confirmed net, then sends", async () => {
    const { service, request, execute, publish } = setup();

    const outcome = await service.send(ACTOR, PAYOUT_ID, { ...press, note: "Cleared today" });

    expect(outcome).toMatchObject({ ok: true, payout: { status: "in_transit" } });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: PAYOUT_ID,
        eventType: "payout.send_now_requested",
        actorUserId: ACTOR,
        payload: expect.objectContaining({ netAmount: "480.00", note: "Cleared today" }),
      }),
    );
    expect(request).toHaveBeenCalledWith({
      payoutId: PAYOUT_ID,
      actorUserId: ACTOR,
      expectedNetAmount: "480.00",
      retry: false,
      note: "Cleared today",
    });
    expect(execute).toHaveBeenCalledWith(PAYOUT_ID);
    expect(request.mock.invocationCallOrder[0]).toBeLessThan(
      execute.mock.invocationCallOrder[0] as number,
    );
  });

  it("is not found for an unknown payout, and sends nothing", async () => {
    const result = setup({ payout: null });

    await expect(result.service.send(ACTOR, PAYOUT_ID, press)).rejects.toThrow(PayoutNotFoundError);
    expectNothingSent(result);
  });

  it.each([
    [
      "a payout that is not scheduled",
      { payout: { ...scheduled, status: "paid" } },
      "not_scheduled",
    ],
    [
      "a net at the approval threshold",
      {
        payout: { ...scheduled, netAmount: "10000.00" },
        lines: [{ kind: "sale", amount: "10000.00", paymentId: "pay-1" }],
      },
      "needs_second_person",
    ],
    ["a sale the buyer paid outside Stripe", { paidOutsideStripe: true }, "paid_outside_stripe"],
    [
      "a sale with no buyer payment behind it",
      { lines: [{ kind: "sale", amount: "480.00", paymentId: null }] },
      "no_source_payment",
    ],
    [
      "a positive adjustment nobody approved",
      {
        payout: { ...scheduled, netAmount: "730.00" },
        lines: [...oneSale, { id: "adj-1", kind: "adjustment", amount: "250.00", paymentId: null }],
      },
      "adjustment_needs_approval",
    ],
    [
      "a positive platform credit",
      {
        payout: { ...scheduled, netAmount: "530.00" },
        lines: [...oneSale, { kind: "platform_credit", amount: "50.00", paymentId: null }],
      },
      "credit_needs_approval",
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
      lines: [{ kind: "sale", amount: "9999.99", paymentId: "pay-1" }],
    });
    expect(
      await below.service.send(ACTOR, PAYOUT_ID, { expectedNetAmount: "9999.99" }),
    ).toMatchObject({ ok: true });

    const at = setup({
      payout: { ...scheduled, netAmount: "10000.00" },
      lines: [{ kind: "sale", amount: "10000.00", paymentId: "pay-1" }],
    });
    expect(
      await at.service.send(ACTOR, PAYOUT_ID, { expectedNetAmount: "10000.00" }),
    ).toMatchObject({ ok: false, reason: "needs_second_person" });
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
    // The first press holds the claim while its send is still running.
    let release: () => void = () => undefined;
    first.execute.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ state: "settled", message: "sent" });
        }),
    );

    const pending = first.service.send(ACTOR, PAYOUT_ID, press);
    await vi.waitFor(() => expect(first.execute).toHaveBeenCalled());
    const outcome = await second.service.send(OTHER, PAYOUT_ID, press);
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
    await setup({ store }).service.send(ACTOR, PAYOUT_ID, press);
    const late = setup({ store, payout: { ...scheduled, status: "in_transit" } });

    const outcome = await late.service.send(OTHER, PAYOUT_ID, press);

    expect(outcome).toMatchObject({ ok: false, message: "Already being paid by Priya Shah." });
    expectNothingSent(late);
  });

  it.each([
    ["payout_state_changed", "payout_state_changed"],
    ["figures_changed", "figures_changed"],
    ["paid_outside_stripe", "paid_outside_stripe"],
    ["dispute_awaiting_allocation", "dispute_awaiting_allocation"],
    ["connect_not_ready", "stripe_setup_incomplete"],
    ["no_connect_account", "no_stripe_account"],
    ["stripe_not_configured", "stripe_not_configured"],
    ["no_source_payment", "no_source_payment"],
    ["stripe_unreachable", "source_lookup_failed"],
    ["charge_too_small", "charge_too_small"],
    ["unapproved_extra", "unapproved_extra"],
    ["nothing_to_send", "nothing_to_send"],
    ["legacy_transfer", "legacy_transfer"],
    ["guard_refused", "already_in_flight"],
  ])("answers a press refused as %s with its own message", async (reason, expected) => {
    const result = setup({ requested: { ok: false, reason, message: "Why it was refused." } });

    const outcome = await result.service.send(ACTOR, PAYOUT_ID, press);

    expect(outcome).toEqual({ ok: false, reason: expected, message: "Why it was refused." });
    expect(result.execute).not.toHaveBeenCalled();
  });

  it("releases the claim after a refusal, so the person can try again", async () => {
    const store = new InMemoryIdempotencyStore();
    const refused = setup({
      store,
      requested: { ok: false, reason: "stripe_unreachable", message: "Didn't answer" },
    });
    await refused.service.send(ACTOR, PAYOUT_ID, press);

    const retry = setup({ store });
    await expect(retry.service.send(OTHER, PAYOUT_ID, press)).resolves.toMatchObject({ ok: true });
  });
});

describe("AdminPayoutSendNowService.send when money may have moved", () => {
  it("says what was sent when some transfers were refused, and never that nothing was sent", async () => {
    const result = setup({
      after: { ...scheduled, status: "failed" },
      execution: { state: "settled", message: "£300.00 of £480.00 sent · 1 transfer not sent" },
    });

    const outcome = await result.service.send(ACTOR, PAYOUT_ID, press);

    expect(outcome).toEqual({
      ok: false,
      reason: "partly_sent",
      message: "£300.00 of £480.00 sent · 1 transfer not sent",
    });
  });

  it("says Stripe could not confirm every transfer while one is still unconfirmed", async () => {
    const result = setup({
      after: { ...scheduled, status: "sending" },
      execution: { state: "waiting", reason: "transfers_in_flight" },
    });

    const outcome = await result.service.send(ACTOR, PAYOUT_ID, press);

    expect(outcome).toEqual({
      ok: false,
      reason: "outcome_unknown",
      message:
        "We couldn't confirm every transfer with Stripe. Check the payout in Stripe, and don't pay it another way until it's settled.",
    });
  });

  it("keeps the claim after the press was accepted, so a second press is told who sent it", async () => {
    const store = new InMemoryIdempotencyStore();
    await setup({
      store,
      execution: { state: "waiting", reason: "stripe_unreachable" },
    }).service.send(ACTOR, PAYOUT_ID, press);
    const late = setup({ store, payout: { ...scheduled, status: "sending" } });

    await expect(late.service.send(OTHER, PAYOUT_ID, press)).resolves.toMatchObject({
      ok: false,
      message: "Already being paid by Priya Shah.",
    });
  });
});

describe("AdminPayoutSendNowService.send audit", () => {
  it("records a refusal after the request, with its reason and the actor", async () => {
    const result = setup({
      requested: { ok: false, reason: "figures_changed", message: "The figures changed." },
    });

    await result.service.send(ACTOR, PAYOUT_ID, press);

    const types = result.publish.mock.calls.map((call) => call[0].eventType);
    expect(types).toEqual(["payout.send_now_requested", "payout.send_now_refused"]);
    expect(result.publish.mock.calls[1]?.[0]).toMatchObject({
      aggregateId: PAYOUT_ID,
      actorUserId: ACTOR,
      payload: expect.objectContaining({ reason: "figures_changed" }),
    });
  });

  it("records no refusal for a success, or for a refusal made before anything was recorded", async () => {
    const ok = setup();
    await ok.service.send(ACTOR, PAYOUT_ID, press);
    expect(ok.publish.mock.calls.map((call) => call[0].eventType)).toEqual([
      "payout.send_now_requested",
    ]);

    const early = setup({ paidOutsideStripe: true });
    await early.service.send(ACTOR, PAYOUT_ID, press);
    expect(early.publish).not.toHaveBeenCalled();
  });
});
