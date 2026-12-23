import { describe, expect, it } from "vitest";
import { renderMarkdownSummary } from "./markdown-summary.js";
import { buildSummary } from "./summary.js";

describe("renderMarkdownSummary", () => {
  const summary = buildSummary({
    runId: "r",
    mode: "test",
    stripeApiVersion: "v",
    startedAt: new Date(0),
    finishedAt: new Date(0),
    startingBalances: {
      platform: { available: 100, pending: 5 },
      connected: { available: 0, pending: 0 },
    },
    steps: [
      {
        id: "over.sale.transfer",
        scenario: "over",
        kind: "probe",
        control: false,
        description: "d",
        request: { amount: 1 },
        ok: false,
        error: { type: "T", code: "amount_too_large", message: "a | b", param: null },
        balanceChange: {
          platformAvailable: 0,
          platformPending: 0,
          connectedAvailable: 0,
          connectedPending: 0,
        },
      },
      {
        id: "other.sale.charge",
        scenario: "other",
        kind: "setup",
        control: false,
        description: "d",
        request: {},
        ok: true,
      },
    ],
    cleanup: [
      { action: "delete", ok: false, error: { type: "T", code: "c", message: "m", param: null } },
    ],
  });

  it("has a table per scenario, the starting balances and failed cleanup", () => {
    const md = renderMarkdownSummary(summary);
    expect(md).toContain("#### over");
    expect(md).toContain("#### other");
    expect(md).toContain("Platform: 100 available, 5 pending");
    expect(md).toContain(
      "| over.sale.transfer | probe | no | amount_too_large: a \\| b | 0 / 0 | 0 / 0 |",
    );
    expect(md).toContain("| other.sale.charge | setup | yes |  | not read | not read |");
    expect(md).toContain("- Failed: delete (c: m)");
  });
});
