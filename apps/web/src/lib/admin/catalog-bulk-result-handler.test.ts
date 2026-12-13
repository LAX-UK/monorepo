import { describe, expect, it, vi } from "vitest";
import { handleBulkActionResult } from "./catalog-bulk-result-handler";

const args = { onPartialClear: vi.fn(), refresh: vi.fn() };

describe("handleBulkActionResult", () => {
  it("reports a clean run as a success and clears the selection", () => {
    const out = handleBulkActionResult({
      ...args,
      operationLabel: "Publish",
      result: { ok: true, data: { attempted: 3, failed: 0, succeeded: 3, errors: [] } },
    });
    expect(out).toMatchObject({ variant: "success", shouldClear: true, shouldRefresh: true });
  });

  it("warns on a partial failure, with how many worked and the first reason", () => {
    const out = handleBulkActionResult({
      ...args,
      operationLabel: "Withdraw",
      result: {
        ok: true,
        data: {
          attempted: 3,
          failed: 1,
          succeeded: 2,
          errors: [{ id: "lot-3", message: "Lot has bids" }],
        },
      },
    });
    expect(out.variant).toBe("warning");
    expect(out.message).toContain("2 of 3");
    expect(out.message).toContain("Lot has bids");
    expect(out.shouldRefresh).toBe(true);
  });

  it("shows an error and keeps the selection when every row failed", () => {
    const out = handleBulkActionResult({
      ...args,
      operationLabel: "Withdraw",
      result: {
        ok: false,
        error: "Bulk action failed",
        meta: {
          bulk: {
            attempted: 2,
            failed: 2,
            succeeded: 0,
            errors: [{ id: "a", message: "Lot has bids" }],
          },
        },
      },
    });
    expect(out).toMatchObject({ variant: "error", shouldClear: false, shouldRefresh: false });
    expect(out.message).toBe("Lot has bids");
  });

  it("shows the request error and changes nothing when the whole call failed", () => {
    const out = handleBulkActionResult({
      ...args,
      operationLabel: "Withdraw",
      result: { ok: false, error: "Network error" },
    });
    expect(out).toEqual({
      ok: false,
      message: "Network error",
      variant: "error",
      shouldClear: false,
      shouldRefresh: false,
    });
  });
});
