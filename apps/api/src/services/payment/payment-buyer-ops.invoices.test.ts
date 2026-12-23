import type { PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { IBuyerInvoiceCopies } from "./buyer-invoice-copies.js";
import { listEntityPaymentsForBuyerApi, listMyPaymentsForBuyerApi } from "./payment-buyer-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

const payment = (id: string, over: Partial<PaymentRecord> = {}): PaymentRecord =>
  ({
    id,
    lotId: `lot-${id}`,
    buyerId: "user-1",
    buyerLegalEntityId: "le-person",
    invoiceId: `inv-${id}`,
    amount: "100.00",
    platformFee: "5.00",
    status: "captured",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...over,
  }) as PaymentRecord;

function setUp(rows: PaymentRecord[]) {
  const forPayments = vi.fn(async (list: ReadonlyArray<{ id: string }>) => {
    const out = new Map<string, never>();
    for (const p of list) {
      out.set(p.id, { kind: "books", number: `N-${p.id}`, documentId: `doc-${p.id}` } as never);
    }
    return out;
  });
  const buyerInvoiceCopies: IBuyerInvoiceCopies = { forPayments };
  const entities = [
    { id: "le-person", kind: "individual" },
    { id: "le-org", kind: "organisation" },
  ];
  const deps = {
    payments: {
      listByBuyerId: async () => rows,
      listByBuyerLegalEntityId: async () => rows,
    },
    lots: {
      findById: async (id: string) => ({
        id,
        title: id,
        images: [],
        winnerId: id === "lot-agent" ? "someone-else" : "user-1",
      }),
    },
    legalEntityRepository: {
      findById: async () => null,
      findByIds: async (ids: string[]) => entities.filter((e) => ids.includes(e.id)),
    },
    buyerInvoiceCopies,
  } as unknown as PaymentServiceDeps;
  return { deps, forPayments };
}

describe("buyer payment lists and invoices", () => {
  it("reads no invoice for a caller that does not show them", async () => {
    const { deps, forPayments } = setUp([payment("a")]);
    const { data } = await listMyPaymentsForBuyerApi(deps, "user-1", {});
    expect(forPayments).not.toHaveBeenCalled();
    expect(data[0]?.invoiceNumber).toBeNull();
    expect(data[0]?.invoiceDocumentId).toBeNull();
  });

  it("reads every invoice of the list in one batch for the list that shows them", async () => {
    const { deps, forPayments } = setUp([payment("a"), payment("b"), payment("c")]);
    const { data } = await listMyPaymentsForBuyerApi(deps, "user-1", {
      invoices: { userId: "user-1", membership: null },
    });
    expect(forPayments).toHaveBeenCalledTimes(1);
    expect(data.map((r) => r.invoiceLink)).toEqual(["books_copy", "books_copy", "books_copy"]);
    expect(data[0]?.invoiceDocumentId).toBe("doc-a");
  });

  it("personal list: an organisation's invoice shows its number but offers no download", async () => {
    const { deps } = setUp([payment("a", { buyerLegalEntityId: "le-org" })]);
    const { data } = await listMyPaymentsForBuyerApi(deps, "user-1", {
      invoices: { userId: "user-1", membership: null },
    });
    expect(data[0]?.invoiceNumber).toBe("N-a");
    expect(data[0]?.invoiceDocumentId).toBeNull();
    expect(data[0]?.invoiceLink).toBeNull();
  });

  it("organisation list: only a member who moves the money may download", async () => {
    const rows = [payment("a", { buyerLegalEntityId: "le-org", lotId: "lot-agent" })];
    for (const [role, allowed] of [
      ["finance", true],
      ["admin", true],
      ["owner", true],
      ["viewer", false],
    ] as const) {
      const { deps } = setUp(rows);
      const { data } = await listEntityPaymentsForBuyerApi(deps, "le-org", {
        invoices: { userId: "user-2", membership: { role, isImpersonation: false } },
      });
      expect(data[0]?.invoiceNumber, role).toBe("N-a");
      expect(data[0]?.invoiceDocumentId, role).toBe(allowed ? "doc-a" : null);
    }
  });

  it("organisation list: an impersonating platform admin is read-only", async () => {
    const { deps } = setUp([payment("a", { buyerLegalEntityId: "le-org" })]);
    const { data } = await listEntityPaymentsForBuyerApi(deps, "le-org", {
      invoices: { userId: "user-2", membership: { role: "owner", isImpersonation: true } },
    });
    expect(data[0]?.invoiceDocumentId).toBeNull();
  });

  it("personal list: only the person who won it may download", async () => {
    const { deps } = setUp([payment("a", { lotId: "lot-agent" })]);
    const { data } = await listMyPaymentsForBuyerApi(deps, "user-1", {
      invoices: { userId: "user-1", membership: null },
    });
    expect(data[0]?.invoiceNumber).toBe("N-a");
    expect(data[0]?.invoiceLink).toBeNull();
  });
});
