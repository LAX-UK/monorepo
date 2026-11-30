// @vitest-environment jsdom
import type { AdminCatalogueCheckRun } from "@auction/shop-contracts";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CatalogueCheckSection } from "./catalogue-check-section.client";

const counts = { create: 1, update: 2, unchanged: 5, hold: 1, skipped: 1, stale: 0 };
const nightly: AdminCatalogueCheckRun = {
  kind: "nightly",
  mode: "dry_run",
  status: "finished",
  startedAt: "2026-11-23T02:30:00.000Z",
  finishedAt: "2026-11-23T02:41:00.000Z",
  readProducts: 9,
  readPrintProducts: 4,
  creditsRemaining: 41_000,
  outcomes: { Products: counts, Print_Products: { ...counts, hold: 2 } },
  reasons: [{ module: "Print_Products", outcome: "hold", reason: "run_spec_taken", count: 2 }],
  wouldIssue: [
    {
      module: "Products",
      zohoRecordId: "4500000000000000111",
      title: "Evening Field",
      code: "LAX-ORI-QZ-GAC-26-0008",
    },
  ],
  oldestHoldAt: "2026-11-20T10:00:00.000Z",
};

describe("CatalogueCheckSection", () => {
  it("draws nothing where the API does not report the catalogue check", () => {
    const { container } = render(<CatalogueCheckSection catalogue={undefined} />);
    expect(container.innerHTML).toBe("");
  });

  it("says no check has run yet before the first night", () => {
    render(<CatalogueCheckSection catalogue={{ incremental: null, nightly: null }} />);
    expect(
      screen.getByRole("heading", { name: "Print runs and originals from Zoho" }),
    ).toBeTruthy();
    expect(screen.getByText(/No catalogue check has run yet/)).toBeTruthy();
  });

  it("shows a dry run's figures, why records would be held and the codes LAX would issue", () => {
    render(<CatalogueCheckSection catalogue={{ incremental: null, nightly }} />);
    expect(screen.getByText(/Nothing is applied in LAX or written to Zoho/)).toBeTruthy();
    const figures = screen.getByRole("region", { name: "Last nightly check" });
    expect(within(figures).getByText("Would be held")).toBeTruthy();
    expect(within(figures).getByText("3")).toBeTruthy();
    expect(
      screen.getByText(/Another run of the original has the same size and paper/),
    ).toBeTruthy();
    expect(screen.getByText("LAX-ORI-QZ-GAC-26-0008")).toBeTruthy();
    expect(screen.getByText(/Originals · Evening Field/)).toBeTruthy();
  });

  it("says plainly when a pass stopped at the credit floor or for a missing Zoho scope", () => {
    render(
      <CatalogueCheckSection
        catalogue={{
          incremental: { ...nightly, kind: "incremental", status: "stopped_credit_floor" },
          nightly: { ...nightly, status: "scope_missing", finishedAt: null },
        }}
      />,
    );
    expect(screen.getByText("Stopped: Zoho API credits are low")).toBeTruthy();
    expect(screen.getByText("Stopped: LAX may not read Print_Products in Zoho")).toBeTruthy();
    expect(screen.getByText(/^Started /)).toBeTruthy();
  });

  it("says plainly when the flags are out of order or the full check waits after failed ones", () => {
    render(
      <CatalogueCheckSection
        catalogue={{
          incremental: {
            ...nightly,
            kind: "incremental",
            mode: "live",
            flagsOutOfOrder: 3,
            fullPassPending: { failures: 2, retryAt: "2026-11-23T12:00:00.000Z" },
          },
          nightly,
        }}
      />,
    );
    expect(screen.getByText("Flags out of order: nothing was applied")).toBeTruthy();
    expect(screen.getByText(/refused 3 records .*PRINT_CATALOGUE_MASTER=lax/)).toBeTruthy();
    expect(screen.getByText("Full check waiting after a failed one")).toBeTruthy();
    expect(screen.getByText(/The last 2 full checks after the allow-list changed/)).toBeTruthy();
  });

  it("shows no notice for a pass with nothing out of order", () => {
    render(<CatalogueCheckSection catalogue={{ incremental: null, nightly }} />);
    expect(screen.queryByText(/Flags out of order/)).toBeNull();
    expect(screen.queryByText(/Full check waiting/)).toBeNull();
  });
});
