import { SaleStatusBadge } from "@/components/marketing/sale-status-badge";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sale/use-active-sale-countdown-end-iso", () => ({
  useActiveSaleCountdownEndIso: () => null,
}));

describe("SaleStatusBadge", () => {
  it("shows the live label as text, never painted over by a descendant background", () => {
    render(<SaleStatusBadge status="active" />);
    const label = screen.getByText("Live");
    const badge = label.closest("[data-tone]");

    expect(label.className).not.toMatch(/\bbg-/);
    expect(badge?.className).not.toMatch(/\[&_span\]:bg-/);
    expect(badge?.querySelector("[data-shape='dot']")).not.toBeNull();
  });

  it("says Closing now for an ATG sale whose lots are closing, never Live, with no clock", () => {
    render(<SaleStatusBadge status="active" pill={{ label: "Closing now", dot: true }} />);
    expect(screen.getByText("Closing now")).toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("draws over the picture as the kit's on-image badge, not an overlay-tone pill", () => {
    render(<SaleStatusBadge status="active" />);
    const badge = screen.getByText("Live").closest("[data-tone]");
    expect(badge?.className).toContain("var(--lax-surface");
    expect(badge?.className).not.toMatch(/overlay-/);
    expect(screen.getByLabelText("Live auction")).toBeInTheDocument();
  });
});
