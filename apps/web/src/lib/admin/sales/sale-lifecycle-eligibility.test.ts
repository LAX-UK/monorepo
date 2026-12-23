import type { SaleStatus } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  type SaleLifecycleTarget,
  isSaleLifecycleOpOffered,
  saleLifecycleSkipReason,
} from "./sale-lifecycle-eligibility";

const sale = (
  status: SaleStatus,
  patch: Partial<SaleLifecycleTarget> = {},
): SaleLifecycleTarget => ({
  status,
  canDelete: false,
  atgRefusal: null,
  ...patch,
});

describe("sale lifecycle eligibility", () => {
  it("covers a draft for publish, and any open sale for cancel", () => {
    expect(saleLifecycleSkipReason("publish", sale("draft"))).toBeNull();
    expect(saleLifecycleSkipReason("publish", sale("scheduled"))).toBe("is not a draft");
    for (const status of ["draft", "scheduled", "active"] as const) {
      expect(saleLifecycleSkipReason("cancel", sale(status))).toBeNull();
    }
    for (const status of ["ended", "cancelled"] as const) {
      expect(saleLifecycleSkipReason("cancel", sale(status))).toBe("has ended or is cancelled");
    }
  });

  it("covers delete only where the API says the sale can be deleted", () => {
    expect(saleLifecycleSkipReason("delete", sale("draft", { canDelete: true }))).toBeNull();
    expect(saleLifecycleSkipReason("delete", sale("draft"))).toBe("cannot be deleted");
  });

  it("skips a sale ATG owns for all three, with the same reason", () => {
    const onAtg = sale("draft", { canDelete: true, atgRefusal: "Bidding is open on ATG." });
    for (const op of ["publish", "cancel", "delete"] as const) {
      expect(saleLifecycleSkipReason(op, onAtg)).toBe("runs on ATG");
    }
  });

  it("leaves the menu's own question to status and delete eligibility", () => {
    const onAtg = sale("draft", { atgRefusal: "x" });
    expect(isSaleLifecycleOpOffered("publish", onAtg)).toBe(true);
    expect(isSaleLifecycleOpOffered("delete", onAtg)).toBe(false);
  });
});
