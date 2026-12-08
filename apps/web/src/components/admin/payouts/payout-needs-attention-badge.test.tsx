import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PayoutNeedsAttentionBadge } from "./payout-needs-attention-badge";

const flagged = { needsAttention: true, needsAttentionSince: "Tue 8 Dec, 10:00 GMT" };

describe("PayoutNeedsAttentionBadge", () => {
  it("says when the payout was flagged, for a screen reader", () => {
    render(<PayoutNeedsAttentionBadge row={flagged} />);
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
    expect(screen.getByText(/since Tue 8 Dec, 10:00 GMT/)).toHaveClass("sr-only");
  });

  it("shows the age beside the badge where asked", () => {
    render(<PayoutNeedsAttentionBadge row={flagged} showSince />);
    expect(screen.getByText("since Tue 8 Dec, 10:00 GMT")).not.toHaveClass("sr-only");
  });

  it("shows nothing when the payout is not flagged", () => {
    const { container } = render(
      <PayoutNeedsAttentionBadge row={{ needsAttention: false, needsAttentionSince: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
