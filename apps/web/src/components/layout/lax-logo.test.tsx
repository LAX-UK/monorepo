import { LaxLogo } from "@/components/layout/lax-logo";
import { LAX_PRODUCT_NAMES, legalEntityFor } from "@/lib/brand";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("LaxLogo", () => {
  it("names the product, LAX Bid, and no company, for screen readers", () => {
    render(<LaxLogo />);

    const images = screen.getAllByRole("img");
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image).toHaveAttribute("alt", LAX_PRODUCT_NAMES.bid);
    }
  });

  it("shows Bid's operating company under the typeset wordmark", () => {
    render(<LaxLogo imageSrc="" />);

    expect(screen.getByText(legalEntityFor("bid").name)).toBeInTheDocument();
    expect(screen.queryByText(/London Auction House/)).not.toBeInTheDocument();
  });
});
