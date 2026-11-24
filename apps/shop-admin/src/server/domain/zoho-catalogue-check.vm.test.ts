import { HOLD_REASONS } from "@auction/artwork-register-contracts";
import type { AdminCatalogueCheckRun } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import {
  CATALOGUE_HOLD_REASON_LABEL,
  CATALOGUE_OTHER_REASON_LABEL,
  catalogueFigures,
  catalogueReasonLabel,
  catalogueRunNotices,
} from "./zoho-catalogue-check.vm";

const zero = { create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 };

describe("catalogue check view model", () => {
  it("adds both modules' outcomes and words every figure as what LAX would do", () => {
    const run = {
      readProducts: 4,
      readPrintProducts: 2,
      outcomes: {
        Products: { ...zero, create: 2, skipped: 1 },
        Print_Products: { ...zero, create: 1, update: 1, hold: 1 },
      },
    } as AdminCatalogueCheckRun;
    expect(catalogueFigures(run)).toEqual([
      { id: "originals", label: "Originals read", value: "4" },
      { id: "runs", label: "Print runs read", value: "2" },
      { id: "create", label: "Would be added", value: "3" },
      { id: "update", label: "Would be updated", value: "1" },
      { id: "hold", label: "Would be held", value: "1" },
      { id: "skipped", label: "Left out", value: "1" },
    ]);
  });

  it("words the conventions' reasons and falls back for one it does not know", () => {
    expect(catalogueReasonLabel("stock_code_typed")).toBe(
      "Stock code typed in Zoho (LAX issues it)",
    );
    expect(catalogueReasonLabel("collection_code_missing")).toBe(
      "No Collection_Code to issue the stock code",
    );
    expect(catalogueReasonLabel("something_new")).toBe("Another reason");
  });

  it("labels every hold reason in the contracts' list, each in its own words", () => {
    for (const reason of HOLD_REASONS) {
      expect(catalogueReasonLabel(reason)).toBe(CATALOGUE_HOLD_REASON_LABEL[reason]);
      expect(catalogueReasonLabel(reason)).not.toBe("Another reason");
    }
    const labels = Object.values(CATALOGUE_HOLD_REASON_LABEL);
    expect(new Set(labels).size).toBe(labels.length);
    expect(Object.keys(CATALOGUE_HOLD_REASON_LABEL).sort()).toEqual([...HOLD_REASONS].sort());
  });

  it("labels the holds the page used to miss", () => {
    expect(catalogueReasonLabel("item_type_locked")).toBe(
      "Item type changed after a lot was created",
    );
    expect(catalogueReasonLabel("restricted_material")).toBe(
      "Restricted material not cleared in LAX",
    );
    expect(catalogueReasonLabel("identity_code_conflict")).toBe(
      "Stock code changed in Zoho (LAX keeps its own)",
    );
  });

  it("labels the skip and create reasons, which are not holds", () => {
    expect(catalogueReasonLabel("would_issue_stock_code")).toBe("LAX would issue the stock code");
    expect(catalogueReasonLabel("not_found_in_zoho")).toBe("Deleted in Zoho");
    expect(catalogueReasonLabel("not_an_original")).toBe("A print in Products, not an original");
    for (const reason of Object.keys(CATALOGUE_OTHER_REASON_LABEL)) {
      expect((HOLD_REASONS as readonly string[]).includes(reason)).toBe(false);
    }
  });

  it("does not treat an object's own names as reasons", () => {
    expect(catalogueReasonLabel("toString")).toBe("Another reason");
    expect(catalogueReasonLabel("constructor")).toBe("Another reason");
  });

  it("words a live pass's flags out of order and a full check waiting, and nothing otherwise", () => {
    const base = {
      flagsOutOfOrder: undefined,
      fullPassPending: undefined,
    } as unknown as AdminCatalogueCheckRun;
    const at = (iso: string) => `at ${iso}`;
    expect(catalogueRunNotices(base, at)).toEqual([]);
    const notices = catalogueRunNotices(
      {
        ...base,
        flagsOutOfOrder: 1,
        fullPassPending: { failures: 1, retryAt: "2026-11-23T12:00:00.000Z" },
      },
      at,
    );
    expect(notices.map((n) => [n.id, n.tone])).toEqual([
      ["flags_out_of_order", "danger"],
      ["full_pass_pending", "warning"],
    ]);
    expect(notices[0]?.detail).toMatch(/refused 1 record because/);
    expect(notices[1]?.detail).toMatch(/runs at at 2026-11-23T12:00:00.000Z/);
    const repeated = catalogueRunNotices(
      { ...base, fullPassPending: { failures: 3, retryAt: "2026-11-23T12:00:00.000Z" } },
      at,
    );
    expect(repeated[0]).toMatchObject({ tone: "danger" });
    expect(repeated[0]?.detail).toMatch(/^The last 3 full checks/);
  });
});
