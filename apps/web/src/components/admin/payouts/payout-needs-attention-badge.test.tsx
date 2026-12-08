import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PayoutNeedsAttentionBadge } from "./payout-needs-attention-badge";

describe("PayoutNeedsAttentionBadge", () => {
  it("says when the payout was flagged", () => {
    render(
      <PayoutNeedsAttentionBadge row={{ needsAttention: true, needsAttentionSince: "8 Dec" }} />,
    );
    expect(screen.getByText("Needs attention")).toBeInTheDocument();
    expect(screen.getByText(/since 8 Dec/)).toBeInTheDocument();
  });

  it("shows nothing when the payout is not flagged", () => {
    const { container } = render(
      <PayoutNeedsAttentionBadge row={{ needsAttention: false, needsAttentionSince: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
