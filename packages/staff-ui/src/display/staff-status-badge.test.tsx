import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StaffStatusBadge } from "./staff-status-badge.js";

describe("StaffStatusBadge", () => {
  it("draws the shape the status map set", () => {
    const { container } = render(
      <StaffStatusBadge status={{ label: "Cancelled", tone: "neutral", shape: "alert" }} />,
    );
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(container.querySelector('[data-shape="alert"]')).not.toBeNull();
  });

  it("draws a check for Ended, not the neutral ring", () => {
    const { container } = render(
      <StaffStatusBadge status={{ label: "Ended", tone: "neutral", shape: "check" }} />,
    );
    expect(container.querySelector('[data-shape="check"]')).not.toBeNull();
    expect(container.querySelector('[data-shape="ring"]')).toBeNull();
  });

  it("falls back to the tone's own cue when the map sets no shape", () => {
    const { container } = render(<StaffStatusBadge status={{ label: "Draft", tone: "neutral" }} />);
    expect(container.querySelector('[data-shape="ring"]')).not.toBeNull();
  });

  it("shows the live dot for a live status", () => {
    const { container } = render(
      <StaffStatusBadge status={{ label: "Live", tone: "live", live: true }} />,
    );
    expect(container.querySelector('[data-shape="dot"]')).not.toBeNull();
  });
});
