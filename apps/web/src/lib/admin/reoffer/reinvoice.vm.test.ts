import type { ReinvoiceStatus } from "@auction/validators";
import { describe, expect, it } from "vitest";
import { REINVOICE_COPY, reinvoiceVm } from "./reinvoice.vm";

const INVOICE = "7f3a0a52-0b8e-4a63-b7a9-3c2a4b1f0d11";
const NEW_INVOICE = "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11";

const available = (over: Partial<Extract<ReinvoiceStatus, { state: "available" }>> = {}) =>
  ({
    state: "available",
    canAct: true,
    invoiceId: INVOICE,
    creditedInvoiceNumber: "LAX-B-2026-0412",
    lotTitle: "The Winter Study",
    buyerAccountName: "Defaulting Ltd",
    totalMinor: 11_440_000,
    lateMoneyMinor: null,
    ...over,
  }) satisfies ReinvoiceStatus;

describe("reinvoiceVm", () => {
  it("leaves the row out when the status could not be read", () => {
    expect(reinvoiceVm(null, "The Winter Study")).toBeNull();
    expect(reinvoiceVm(undefined, "The Winter Study")).toBeNull();
  });

  it("offers Re-invoice with what the dialog will say, in plain words", () => {
    const vm = reinvoiceVm(available(), "The Winter Study");
    expect(vm).toEqual({
      kind: "available",
      summary: REINVOICE_COPY.availableSummary,
      actionLabel: "Re-invoice",
      dialog: {
        title: "Raise a new invoice for The Winter Study?",
        description: REINVOICE_COPY.dialogDescription,
        confirmLabel: "Raise new invoice",
        facts: [
          { label: "Cancelled invoice", value: "LAX-B-2026-0412" },
          { label: "New invoice total", value: "£114,400.00" },
          { label: "Buyer", value: "Defaulting Ltd" },
        ],
        contactBuyer: REINVOICE_COPY.contactBuyer,
      },
    });
  });

  it("says what the buyer has already paid, and that it is applied to the new invoice", () => {
    const vm = reinvoiceVm(available({ lateMoneyMinor: 11_440_000 }), "The Winter Study");
    expect(vm).toMatchObject({
      kind: "available",
      dialog: {
        description: REINVOICE_COPY.dialogDescriptionPaid,
        contactBuyer: REINVOICE_COPY.contactBuyerPaid,
      },
    });
    expect(vm?.kind === "available" && vm.dialog.facts).toContainEqual({
      label: "Already paid",
      value: "£114,400.00",
    });
    expect(REINVOICE_COPY.dialogDescriptionPaid).toMatch(
      /payment is applied to it, so the new invoice is paid at once/,
    );
    // The other case never claims money has arrived, and says who is asked to pay.
    expect(REINVOICE_COPY.dialogDescription).toBe(
      "A new invoice is raised for the same lot, the same buyer and the same amount. The buyer is asked to pay it; LAX does not charge their card. The cancelled invoice and its credit note are not changed.",
    );
    expect(REINVOICE_COPY.reasonPlaceholder).toBe(
      "The buyer asked to complete the purchase after the default.",
    );
    expect(REINVOICE_COPY.dialogDescription).not.toMatch(/already paid|applied/);
  });

  it("keeps its help text short: the reason is kept in the audit log", () => {
    expect(REINVOICE_COPY.reasonHelp).toBe("Kept in the audit log.");
  });

  it("leaves out the facts it does not have", () => {
    const vm = reinvoiceVm(
      available({ creditedInvoiceNumber: null, buyerAccountName: null }),
      "The Winter Study",
    );
    expect(vm?.kind === "available" && vm.dialog.facts).toEqual([
      { label: "New invoice total", value: "£114,400.00" },
    ]);
  });

  it("offers no button to someone without finance access, and says why, from the reduced read alone", () => {
    const noPermission = {
      kind: "no_permission",
      summary: "You need finance access to raise a new invoice.",
    };
    for (const state of ["available", "not_available"] as const) {
      expect(reinvoiceVm({ state, canAct: false, invoiceId: INVOICE }, "The Winter Study")).toEqual(
        noPermission,
      );
    }
  });

  it("shows someone without finance access that a new invoice follows, by its number only", () => {
    expect(
      reinvoiceVm(
        {
          state: "done",
          canAct: false,
          invoiceId: INVOICE,
          newInvoiceId: NEW_INVOICE,
          newInvoiceNumber: "LAX-B-2026-0500",
        },
        "x",
      ),
    ).toEqual({
      kind: "done",
      summary: "A new invoice has been raised for this sale.",
      detail: "Invoice LAX-B-2026-0500",
    });
  });

  it("says not available, with the reason the API gave", () => {
    expect(
      reinvoiceVm(
        {
          state: "not_available",
          canAct: true,
          invoiceId: INVOICE,
          code: "not_credited",
          reason: "The credit note for this invoice has not been issued yet.",
        },
        "The Winter Study",
      ),
    ).toEqual({
      kind: "not_available",
      summary: "Not available",
      reason: "The credit note for this invoice has not been issued yet.",
    });
  });

  it("says done, with the new invoice's number once it has one", () => {
    const done = (number: string | null): ReinvoiceStatus => ({
      state: "done",
      canAct: true,
      invoiceId: INVOICE,
      newInvoiceId: NEW_INVOICE,
      newInvoiceNumber: number,
    });
    expect(reinvoiceVm(done("LAX-B-2026-0500"), "x")).toEqual({
      kind: "done",
      summary: "A new invoice has been raised for this sale.",
      detail: "Invoice LAX-B-2026-0500",
    });
    expect(reinvoiceVm(done(null), "x")).toMatchObject({
      kind: "done",
      detail: "It gets its number when it is sent to the books.",
    });
  });
});
