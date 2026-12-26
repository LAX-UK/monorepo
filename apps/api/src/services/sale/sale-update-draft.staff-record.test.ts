import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { SaleServiceDeps } from "./sale-types.js";
import { type UpdateSaleBody, updateDraftSale } from "./sale-update-draft.js";

const ACTOR = "staff-user-1";

function sale(over: Partial<Sale> = {}): Sale {
  return {
    id: "sale-1",
    title: "Evening",
    description: null,
    coverImages: [],
    categoryId: null,
    deliveryMode: "online",
    allowOnlineBidsBeforeGoLive: false,
    streamUrl: null,
    heroPresentation: "cover",
    heroVideoUrl: null,
    status: "draft",
    startTime: new Date("2026-12-10T10:00:00Z"),
    endTime: new Date("2026-12-17T10:00:00Z"),
    previewStartTime: null,
    timeZone: "Europe/London",
    buyerPremiumRate: "0.25",
    buyerPremiumTiers: null,
    terms: null,
    createdAt: new Date(),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...over,
  } as Sale;
}

function setup(stored: Sale, locked?: Sale) {
  const update = vi.fn(async (_id: string, patch: Partial<Sale>) => ({ ...stored, ...patch }));
  const publish = vi.fn().mockResolvedValue(undefined);
  const sink: IDomainEventSink = { publish, withTx: () => sink };
  const saleRepo = {
    findById: vi.fn().mockResolvedValue(stored),
    findByIdForUpdate: vi.fn().mockResolvedValue(locked ?? stored),
    update,
  } as unknown as ISaleRepository;
  const lotRepo = { findBySaleId: vi.fn().mockResolvedValue([]) } as unknown as ILotRepository;
  const deps = {
    saleRepo,
    ...(locked
      ? {
          transactionRunner: { runInTransaction: (fn: (tx: unknown) => unknown) => fn({}) },
          repoFactory: { forTransaction: () => ({ sale: saleRepo, lot: lotRepo }) },
        }
      : {}),
    lotRepo: { findBySaleId: vi.fn().mockResolvedValue([]) } as unknown as ILotRepository,
    domainEventSink: sink,
    resolvePlatformCatalogLegalEntityId: async () => "le-1",
  } as unknown as SaleServiceDeps;
  const run = (patch: Record<string, unknown>, actor: string | null = ACTOR) =>
    updateDraftSale(
      deps,
      "staff",
      stored.id,
      patch as UpdateSaleBody,
      ["administrator"],
      actor ?? undefined,
    );
  const staffEdits = () =>
    publish.mock.calls.filter(([e]) => e.eventType === "sale.updated_by_staff");
  return { run, update, staffEdits };
}

describe("recording a staff edit of a sale", () => {
  it("records who changed what on a draft, with the premium as a string", async () => {
    const { run, staffEdits } = setup(sale());

    const result = await run({ buyerPremiumRate: "0.2", title: "Evening" });

    expect(result.isOk()).toBe(true);
    expect(staffEdits()).toEqual([
      [
        {
          aggregateType: "sale",
          aggregateId: "sale-1",
          eventType: "sale.updated_by_staff",
          payload: { changes: { buyerPremiumRate: { from: "0.25", to: "0.2" } } },
          actorUserId: ACTOR,
        },
      ],
    ]);
  });

  it("records dates as instants", async () => {
    const { run, staffEdits } = setup(sale());

    await run({ endTime: "2026-12-18T10:00:00.000Z" });

    expect(staffEdits()[0]?.[0].payload).toEqual({
      changes: { endTime: { from: "2026-12-17T10:00:00.000Z", to: "2026-12-18T10:00:00.000Z" } },
    });
  });

  it("records an edit of a published sale", async () => {
    const { run, staffEdits } = setup(sale({ status: "scheduled" }));

    const result = await run({ title: "Morning" });

    expect(result.isOk()).toBe(true);
    expect(staffEdits()[0]?.[0].payload).toEqual({
      changes: { title: { from: "Evening", to: "Morning" } },
    });
  });

  it("records nothing when nothing recorded changed", async () => {
    const { run, staffEdits } = setup(sale());
    await run({ title: "Evening", terms: "New terms" });
    expect(staffEdits()).toEqual([]);
  });

  it("records nothing when the write fails, or without an acting staff member", async () => {
    const failed = setup(sale());
    failed.update.mockRejectedValueOnce(new LotError("changed", 409));
    expect((await failed.run({ title: "Morning" })).isErr()).toBe(true);
    expect(failed.staffEdits()).toEqual([]);

    const anonymous = setup(sale());
    await anonymous.run({ title: "Morning" }, null);
    expect(anonymous.staffEdits()).toEqual([]);
  });
});

describe("recording a change of premium bands", () => {
  const bands = [
    { hammerThresholdMinor: 0, rate: "0.25" },
    { hammerThresholdMinor: 100000, rate: "0.2" },
  ];

  it("records the bands as one stable string, sorted, from and to", async () => {
    const { run, staffEdits } = setup(sale({ buyerPremiumTiers: bands }));

    await run({
      buyerPremiumTiers: [
        { hammerThresholdMinor: 100000, rate: "0.15" },
        { hammerThresholdMinor: 0, rate: "0.25" },
      ],
    });

    expect(staffEdits()[0]?.[0].payload).toEqual({
      changes: {
        buyerPremiumTiers: {
          from: '[{"hammerThresholdMinor":"0","rate":"0.25"},{"hammerThresholdMinor":"100000","rate":"0.2"}]',
          to: '[{"hammerThresholdMinor":"0","rate":"0.25"},{"hammerThresholdMinor":"100000","rate":"0.15"}]',
        },
      },
    });
  });

  it("records nothing when the same bands come back in another order", async () => {
    const { run, staffEdits } = setup(sale({ buyerPremiumTiers: bands }));

    await run({ buyerPremiumTiers: [...bands].reverse() });

    expect(staffEdits()).toEqual([]);
  });
});

describe("a change that lands between the read and the lock", () => {
  it("is not attributed to the actor: only their own change is recorded", async () => {
    const read = sale({ title: "Evening" });
    // Another editor renamed the sale before this one took the lock.
    const locked = sale({ title: "Late evening" });
    const { run, staffEdits } = setup(read, locked);

    await run({ title: "Late evening", buyerPremiumRate: "0.2" });

    expect(staffEdits()[0]?.[0].payload).toEqual({
      changes: { buyerPremiumRate: { from: "0.25", to: "0.2" } },
    });
  });
});
