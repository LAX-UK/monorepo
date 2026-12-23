import type {
  ApprovedWithoutPaddle,
  CommittedBidderWithoutPaddle,
  SalePaddleStanding,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { IDomainEventSink } from "./domain-event-sink.js";
import { SalePaddleBackfillService } from "./sale-paddle-backfill.service.js";
import type { EnsureSalePaddleResult } from "./sale-paddle.service.js";

const SALE = { saleId: "sale-1", title: "Sale", status: "active" };
const buyer = (n: number) => ({ userId: `u${n}`, buyerLegalEntityId: "e1" });

function setup(
  over: {
    sales?: (typeof SALE)[];
    approved?: ApprovedWithoutPaddle[];
    committed?: CommittedBidderWithoutPaddle[];
    standing?: Partial<SalePaddleStanding>;
    ensure?: (n: number) => EnsureSalePaddleResult | Error;
    approvedAssign?: (id: string, attempt: number) => "assigned" | "sale_busy" | "changed";
    atg?: boolean;
    batchSize?: number;
  } = {},
) {
  const approved = over.approved ?? [];
  const committed = over.committed ?? [];
  const assignedApproved = new Set<string>();
  const assignedCommitted = new Set<string>();
  const reader = {
    listSales: vi.fn(async () => over.sales ?? [SALE]),
    approvedWithoutPaddle: vi.fn(async (_: string, page: { offset: number; limit: number }) =>
      approved
        .filter((row) => !assignedApproved.has(row.registrationId))
        .slice(page.offset, page.offset + page.limit),
    ),
    committedBiddersWithoutPaddle: vi.fn(
      async (_: string, page: { offset: number; limit: number }) =>
        committed
          .filter((row) => !assignedCommitted.has(row.userId))
          .slice(page.offset, page.offset + page.limit),
    ),
  };
  const attempts = new Map<string, number>();
  const approvedWriter = {
    assign: vi.fn(async (registrationId: string) => {
      const attempt = (attempts.get(registrationId) ?? 0) + 1;
      attempts.set(registrationId, attempt);
      const result = over.approvedAssign?.(registrationId, attempt) ?? "assigned";
      if (result !== "assigned") return { outcome: "skipped" as const, reason: result };
      assignedApproved.add(registrationId);
      const row = approved.find((r) => r.registrationId === registrationId);
      return {
        outcome: "assigned" as const,
        saleId: "sale-1",
        registrationId,
        userId: row?.userId ?? "",
        buyerLegalEntityId: "e1",
        paddleNumber: 100,
      };
    }),
  };
  let ensureCalls = 0;
  const ensurer = {
    ensureSalePaddle: vi.fn(async (input: { userId: string }) => {
      ensureCalls += 1;
      const result =
        over.ensure?.(ensureCalls) ??
        ({ status: "assigned", paddleNumber: 100, saleId: "sale-1" } as const);
      if (result instanceof Error) throw result;
      if (result.status === "assigned") assignedCommitted.add(input.userId);
      return result;
    }),
  };
  const standing = {
    find: vi.fn(
      async (): Promise<SalePaddleStanding> => ({
        saleId: "sale-1",
        saleStatus: "active",
        deliveryMode: "online",
        memberRole: "admin",
        registration: null,
        ...over.standing,
      }),
    ),
  };
  const events = { publish: vi.fn(), withTx: vi.fn() } as unknown as IDomainEventSink;
  const log = { info: vi.fn(), warn: vi.fn() };
  const sleep = vi.fn(async () => undefined);
  const service = new SalePaddleBackfillService({
    reader,
    standing,
    ensurer,
    approvedWriter,
    events,
    channels: {
      getSaleOwnership: vi.fn(async () => ({ sellingPlatform: over.atg ? "atg" : "lax" }) as never),
    },
    log,
    sleep,
    options: { batchSize: over.batchSize ?? 200, busyAttempts: 3, busyBackoffMs: 10 },
  });
  return { service, reader, approvedWriter, ensurer, standing, log, sleep };
}

const approvedRows = (n: number): ApprovedWithoutPaddle[] =>
  Array.from({ length: n }, (_, i) => ({ registrationId: `r${i}`, ...buyer(i) }));
const committedRows = (n: number): CommittedBidderWithoutPaddle[] =>
  Array.from({ length: n }, (_, i) => ({ ...buyer(i), firstCommittedAt: new Date(i) }));

describe("SalePaddleBackfillService", () => {
  it("a dry run reports counts and writes nothing", async () => {
    const { service, approvedWriter, ensurer, standing } = setup({
      approved: approvedRows(2),
      committed: committedRows(3),
    });

    const report = await service.run({ apply: false });

    expect(report.dryRun).toBe(true);
    expect(report.sales[0]?.approved).toMatchObject({ found: 2, assigned: 2 });
    expect(report.sales[0]?.committed).toMatchObject({ found: 3, assigned: 3 });
    expect(approvedWriter.assign).not.toHaveBeenCalled();
    expect(ensurer.ensureSalePaddle).not.toHaveBeenCalled();
    expect(standing.find).toHaveBeenCalledTimes(3);
  });

  it("a dry run applies the same eligibility rule a first bid does", async () => {
    const { service } = setup({
      committed: committedRows(2),
      standing: { memberRole: "buyer_agent" },
    });

    const report = await service.run({ apply: false });

    expect(report.sales[0]?.committed).toMatchObject({
      found: 2,
      assigned: 0,
      skipped: { registration_required: 2 },
    });
  });

  it("a real run assigns every row and reports the same counts", async () => {
    const { service, approvedWriter, ensurer } = setup({
      approved: approvedRows(2),
      committed: committedRows(3),
    });

    const report = await service.run({ apply: true });

    expect(report.dryRun).toBe(false);
    expect(report.totals.approved).toMatchObject({ found: 2, assigned: 2, failed: 0 });
    expect(report.totals.committed).toMatchObject({ found: 3, assigned: 3, failed: 0 });
    expect(approvedWriter.assign).toHaveBeenCalledTimes(2);
    expect(ensurer.ensureSalePaddle).toHaveBeenCalledTimes(3);
    expect(ensurer.ensureSalePaddle).toHaveBeenCalledWith({
      userId: "u0",
      buyerLegalEntityId: "e1",
      saleId: "sale-1",
    });
  });

  it("gives approved registrations their paddle before any other bidder, in listed order", async () => {
    const order: string[] = [];
    const { service, approvedWriter, ensurer } = setup({
      approved: approvedRows(2),
      committed: committedRows(1),
    });
    approvedWriter.assign.mockImplementation(async (id: string) => {
      order.push(`approved:${id}`);
      return {
        outcome: "assigned",
        saleId: "sale-1",
        registrationId: id,
        userId: "x",
        buyerLegalEntityId: "e1",
        paddleNumber: 100,
      } as const;
    });
    ensurer.ensureSalePaddle.mockImplementation(async (input) => {
      order.push(`committed:${input.userId}`);
      return { status: "assigned", paddleNumber: 100, saleId: "sale-1" };
    });

    await service.run({ apply: true });

    expect(order).toEqual(["approved:r0", "approved:r1", "committed:u0"]);
  });

  it("leaves closed sales and sales run on ATG alone", async () => {
    const closed = setup({ sales: [{ ...SALE, status: "ended" }], approved: approvedRows(1) });
    const closedReport = await closed.service.run({ apply: true });
    expect(closedReport.sales[0]).toMatchObject({
      saleSkipped: "sale_not_open",
      approved: { found: 0 },
    });
    expect(closed.reader.approvedWithoutPaddle).not.toHaveBeenCalled();

    const atg = setup({ atg: true, committed: committedRows(1) });
    const atgReport = await atg.service.run({ apply: true });
    expect(atgReport.sales[0]).toMatchObject({ saleSkipped: "atg_sale", committed: { found: 0 } });
    expect(atg.ensurer.ensureSalePaddle).not.toHaveBeenCalled();
  });

  it("walks every page, and rows left for later do not hide the ones behind them", async () => {
    const { service } = setup({
      batchSize: 2,
      committed: committedRows(5),
      ensure: (n) =>
        n === 1
          ? { status: "skipped", reason: "registration_required", saleId: "sale-1" }
          : { status: "assigned", paddleNumber: 100, saleId: "sale-1" },
    });

    const report = await service.run({ apply: true });

    expect(report.sales[0]?.committed).toMatchObject({
      found: 5,
      assigned: 4,
      skipped: { registration_required: 1 },
    });
  });

  it("retries politely while the sale is busy, then leaves the row for the next run", async () => {
    const eventually = setup({
      approved: approvedRows(1),
      approvedAssign: (_id, attempt) => (attempt < 3 ? "sale_busy" : "assigned"),
    });
    const done = await eventually.service.run({ apply: true });
    expect(done.totals.approved).toMatchObject({ assigned: 1, skipped: {} });
    expect(eventually.sleep).toHaveBeenNthCalledWith(1, 10);
    expect(eventually.sleep).toHaveBeenNthCalledWith(2, 20);

    const stuck = setup({ approved: approvedRows(1), approvedAssign: () => "sale_busy" });
    const left = await stuck.service.run({ apply: true });
    expect(left.totals.approved).toMatchObject({
      found: 1,
      assigned: 0,
      skipped: { sale_busy: 1 },
    });
    expect(stuck.approvedWriter.assign).toHaveBeenCalledTimes(3);
  });

  it("counts a registration someone else changed, and carries on", async () => {
    const { service } = setup({
      approved: approvedRows(2),
      approvedAssign: (id) => (id === "r0" ? "changed" : "assigned"),
    });

    const report = await service.run({ apply: true });

    expect(report.totals.approved).toMatchObject({
      found: 2,
      assigned: 1,
      skipped: { changed: 1 },
    });
  });

  it("counts a failure, logs it, and carries on with the rest", async () => {
    const { service, log } = setup({
      committed: committedRows(3),
      ensure: (n) =>
        n === 2 ? new Error("boom") : { status: "assigned", paddleNumber: 100, saleId: "sale-1" },
    });

    const report = await service.run({ apply: true });

    expect(report.totals.committed).toMatchObject({ found: 3, assigned: 2, failed: 1 });
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it("logs one summary line for the run", async () => {
    const { service, log } = setup({ approved: approvedRows(1) });

    await service.run({ apply: false });

    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: "sale_paddle.backfill", dryRun: true, sales: 1 }),
      "sale paddle backfill (dry run)",
    );
  });
});
