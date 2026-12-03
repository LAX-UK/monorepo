import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConsignmentStatusBadge } from "./consignment-status-badge";

describe("ConsignmentStatusBadge", () => {
  it("reads Did not sell, then follows the request and the confirmation", () => {
    const { rerender } = render(<ConsignmentStatusBadge stage="unsold" />);
    expect(screen.getByText("Did not sell")).toBeTruthy();
    rerender(<ConsignmentStatusBadge stage="relist_requested" />);
    expect(screen.getByText("Relist requested")).toBeTruthy();
    rerender(<ConsignmentStatusBadge stage="relist_confirmed" />);
    expect(screen.getByText("Relist confirmed")).toBeTruthy();
  });

  it("tells a request from a confirmed plan by tone", () => {
    const tone = (text: string) =>
      screen.getByText(text).closest("[data-tone]")?.getAttribute("data-tone");
    const { rerender } = render(<ConsignmentStatusBadge stage="relist_requested" />);
    expect(tone("Relist requested")).toBe("info");
    rerender(<ConsignmentStatusBadge stage="relist_confirmed" />);
    expect(tone("Relist confirmed")).toBe("accepted");
  });

  it("keeps the submission status before the sale", () => {
    render(<ConsignmentStatusBadge stage="under_review" />);
    expect(screen.getByText("In review")).toBeTruthy();
  });
});
