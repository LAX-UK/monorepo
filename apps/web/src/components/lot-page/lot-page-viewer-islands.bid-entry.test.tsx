import { LotBidEntryIsland } from "@/components/lot-page/lot-page-viewer-islands";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let resolved = false;
vi.mock("@/lib/lot-page/lot-page-viewer-context", () => ({
  useLotPageViewerOptional: () => null,
  useLotPageViewerResolved: () => resolved,
}));
vi.mock("@/components/lot-page/bid/lot-bid-entry", () => ({
  LotBidEntry: () => <p>Sign in to bid</p>,
  LotBidEntryPending: () => <p>Loading the latest bid</p>,
}));
vi.mock("@/components/layout/account-switcher/account-restore-hop", () => ({
  AccountRestoreHop: () => null,
}));
vi.mock("@/components/layout/account-switcher/accounts-unavailable", () => ({
  AccountsUnavailable: () => null,
}));
vi.mock("@/components/layout/account-switcher/report-restore-stalled", () => ({
  ReportRestoreStalled: () => null,
}));
vi.mock("@/components/legal-entity/acting-entity-cookie-reconciler", () => ({
  ActingEntityCookieReconciler: () => null,
}));
vi.mock("@/components/sections/artwork/artwork-condition-report-cta", () => ({
  ArtworkConditionReportCta: () => null,
}));
vi.mock("@/components/sections/artwork/artwork-watch-toggle", () => ({
  ArtworkWatchToggle: () => null,
}));
vi.mock("@/components/sections/artwork/redesign/lot-more-from-rail", () => ({
  LotMoreFromRail: () => null,
}));
vi.mock("@/lib/context/lot-bid-history-provider", () => ({ LotBidHistoryProvider: () => null }));
vi.mock("@/lib/context/lot-ports", () => ({ LotPortsProvider: () => null }));

const props = { gate: {} } as unknown as Parameters<typeof LotBidEntryIsland>[0];

describe("LotBidEntryIsland", () => {
  it("holds the bid area neutral while who is looking is unknown, never the signed-out copy", () => {
    resolved = false;
    render(<LotBidEntryIsland {...props} />);
    expect(screen.getByText("Loading the latest bid")).toBeInTheDocument();
    expect(screen.queryByText("Sign in to bid")).not.toBeInTheDocument();
  });

  it("draws the bid entry once the viewer is known", () => {
    resolved = true;
    render(<LotBidEntryIsland {...props} />);
    expect(screen.getByText("Sign in to bid")).toBeInTheDocument();
  });
});
