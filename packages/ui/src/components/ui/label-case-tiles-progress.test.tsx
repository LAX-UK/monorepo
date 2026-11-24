import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { MD_MIN_WIDTH_QUERY } from "../../hooks/use-media-query.js";
import { axeViolations } from "../../test/axe.js";
import { elementsWithCapsStyle } from "../../test/label-case.js";
import { AuthOrDivider } from "./auth-or-divider.js";
import { BulkActionBar } from "./bulk-action-bar.js";
import { DateTimePicker } from "./date-time-picker.js";
import { KpiTile } from "./kpi-tile.js";
import { LiveTicker } from "./live-ticker.js";
import { ReviewSplitPane } from "./review-split-pane.js";
import { StatTile } from "./stat-tile.js";
import { UploadProgress } from "./upload-progress.js";
import { WizardContextStrip } from "./wizard-context-strip.js";

/** The tiles, progress and strip family: counts, tickers, bars and form strips. */
const FAMILY: ReadonlyArray<[string, () => ReactElement]> = [
  ["StatTile", () => <StatTile label="Lots sold" value="128" />],
  ["KpiTile with anomaly", () => <KpiTile label="Active lots" value="42" anomaly="Spike" />],
  ["LiveTicker", () => <LiveTicker label="Current bid" value="£12,500" />],
  [
    "BulkActionBar",
    () => (
      <BulkActionBar count={3}>
        <button type="button">Publish</button>
      </BulkActionBar>
    ),
  ],
  ["UploadProgress", () => <UploadProgress value={60} label="Uploading" />],
  [
    "ReviewSplitPane",
    () => (
      <ReviewSplitPane
        recordTitle="Submission"
        decisionTitle="Decision"
        record={<p>Record</p>}
        decision={<p>Decision body</p>}
      />
    ),
  ],
  [
    "WizardContextStrip",
    () => <WizardContextStrip explainer="Add photos." statusText="Saved 2 minutes ago" />,
  ],
  ["AuthOrDivider", () => <AuthOrDivider />],
];

describe("tile, progress and strip labels (TCM-14, CSW-108)", () => {
  it.each(FAMILY)("%s sets its words as written, with no capitals or wide tracking", (_, ui) => {
    const { container } = render(ui());
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });

  it.each(FAMILY)("%s has no axe violations", async (_, ui) => {
    const { container } = render(ui());
    expect(await axeViolations(container)).toEqual([]);
  });

  it("DateTimePicker's Time label is sentence case once the picker opens", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === MD_MIN_WIDTH_QUERY,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    render(<DateTimePicker value="" onChange={vi.fn()} placeholder="Pick date and time" />);
    fireEvent.click(screen.getByRole("button", { name: "Pick date and time" }));
    expect(screen.getByText("Time")).toBeInTheDocument();
    expect(elementsWithCapsStyle(document.body)).toEqual([]);
    vi.unstubAllGlobals();
  });
});
