import { accountingRow } from "@auction/staff-ui/finance/testing";
import type { AccountingQueuePage } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  ACCOUNTING_BAD_REFERENCE,
  ACCOUNTING_LOAD_ERROR,
  accountingApiPath,
  accountingHref,
  accountingRequest,
  isLaxReference,
  toAccountingPageModel,
} from "./accounting.vm";

function page(overrides: Partial<AccountingQueuePage> = {}): AccountingQueuePage {
  return {
    tab: "failed",
    reference: null,
    rows: [accountingRow({ reference: "LAX-SHOP-INV-0001", organisation: "london_art_exchange" })],
    total: 120,
    counts: { needs_person: 1, failed: 120, waiting: 3, issued: 9 },
    issuedToday: 9,
    lastSent: null,
    limit: 50,
    offset: 0,
    unreadable: 0,
    canAct: true,
    partFundedTransfers: [],
    unattributedRefunds: [],
    ...overrides,
  };
}

describe("accounting URL state", () => {
  it("lands on Needs a person, with the default page size and no offset", () => {
    const request = accountingRequest({});
    expect(request).toMatchObject({
      tab: "needs_person",
      limit: 50,
      offset: 0,
      referenceError: false,
    });
  });

  it("reads the tab, the offered page size, the offset and the reference", () => {
    const request = accountingRequest({
      tab: "failed",
      limit: "100",
      offset: "50",
      reference: " LAX-SHOP-INV-0001 ",
    });
    expect(request).toMatchObject({
      tab: "failed",
      limit: 100,
      offset: 50,
      typedReference: "LAX-SHOP-INV-0001",
      referenceError: false,
    });
  });

  it("ignores a page size that is not offered and an offset that is not a number", () => {
    expect(accountingRequest({ limit: "5000", offset: "x" })).toMatchObject({
      limit: 50,
      offset: 0,
    });
  });

  it("flags text that is not a LAX reference", () => {
    expect(accountingRequest({ reference: "hello" }).referenceError).toBe(true);
    expect(isLaxReference("LAX-ART-INV-9")).toBe(true);
    expect(isLaxReference("LAX-")).toBe(false);
    expect(isLaxReference("LAX-SHOP INV")).toBe(false);
  });
});

describe("accounting links and API path", () => {
  it("builds links under /accounting and restarts paging unless the offset is set", () => {
    expect(accountingHref({}, {})).toBe("/accounting");
    expect(accountingHref({ tab: "failed", offset: "50" }, { reference: "LAX-SHOP-INV-1" })).toBe(
      "/accounting?tab=failed&reference=LAX-SHOP-INV-1",
    );
    expect(accountingHref({ tab: "failed" }, { offset: 50 })).toBe(
      "/accounting?tab=failed&offset=50",
    );
    expect(
      accountingHref({ tab: "failed", reference: "LAX-SHOP-INV-1" }, { reference: null }),
    ).toBe("/accounting?tab=failed");
  });

  it("asks the API for the tab, page and reference, and names no company", () => {
    expect(accountingApiPath({ tab: "waiting", reference: null, limit: 25, offset: 0 })).toBe(
      "finance/accounting?tab=waiting&limit=25&offset=0",
    );
    expect(
      accountingApiPath({ tab: "issued", reference: "LAX-ART-INV-2", limit: 50, offset: 50 }),
    ).toBe("finance/accounting?tab=issued&limit=50&offset=50&reference=LAX-ART-INV-2");
  });
});

describe("accounting page model", () => {
  it("pages a long list and links to the previous and next pages", () => {
    const request = accountingRequest({ tab: "failed", offset: "50" });
    const model = toAccountingPageModel(request, page({ offset: 50 }));
    expect(model.canAct).toBe(true);
    expect(model.counts.failed).toBe(120);
    expect(model.pagination).toEqual({
      summary: "51–51 of 120 documents",
      prevHref: "/accounting?tab=failed&offset=0",
      nextHref: "/accounting?tab=failed&offset=51",
    });
  });

  it("is view only when the API says the person may not act", () => {
    const model = toAccountingPageModel(accountingRequest({}), page({ canAct: false }));
    expect(model.canAct).toBe(false);
  });

  it("shows a load error, with no rows and no actions, when the API could not be reached", () => {
    const model = toAccountingPageModel(accountingRequest({}), null);
    expect(model).toMatchObject({ loadError: ACCOUNTING_LOAD_ERROR, rows: [], canAct: false });
  });

  it("answers a malformed reference without a load error", () => {
    const model = toAccountingPageModel(accountingRequest({ reference: "nope" }), null);
    expect(model).toMatchObject({
      loadError: null,
      referenceError: ACCOUNTING_BAD_REFERENCE,
      rows: [],
      filtered: true,
    });
  });
});
