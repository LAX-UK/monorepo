import { LotSalePaddle } from "@/components/lot-page/lot-sale-paddle";
import { type LotViewerView, NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let viewer: LotViewerView = NO_LOT_VIEWER;

vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => ({ viewer }),
}));

describe("LotSalePaddle", () => {
  it("names the paddle the person holds, with the number set apart", () => {
    viewer = { ...NO_LOT_VIEWER, salePaddle: 147 };
    render(<LotSalePaddle />);
    const number = screen.getByText("147");
    expect(number.tagName).toBe("STRONG");
    expect(number.parentElement).toHaveTextContent("Your paddle for this sale: 147");
  });

  it("announces the line politely, from a region that is already in the page", () => {
    viewer = { ...NO_LOT_VIEWER, salePaddle: 147 };
    const { container } = render(<LotSalePaddle />);
    const region = container.querySelector("[aria-live]");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Your paddle for this sale: 147");
    viewer = { ...NO_LOT_VIEWER, salePaddle: null };
    const empty = render(<LotSalePaddle />);
    expect(empty.container.querySelector("[aria-live]")).toBeInTheDocument();
  });

  it("shows nothing before the person holds a paddle", () => {
    viewer = { ...NO_LOT_VIEWER, salePaddle: null };
    const { container } = render(<LotSalePaddle />);
    expect(container).not.toHaveTextContent(/paddle/i);
  });
});
