import { BidLogo } from "@/components/layout/bid-logo";
import { LAX_PRODUCT_NAMES, legalEntityFor } from "@/lib/brand";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("BidLogo", () => {
  it("names the product, lax bid, and no company, for screen readers", () => {
    render(<BidLogo />);

    const images = screen.getAllByRole("img");
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image).toHaveAttribute("alt", LAX_PRODUCT_NAMES.bid);
    }
  });

  it("shows Bid's operating company under the typeset wordmark", () => {
    render(<BidLogo imageSrc="" />);

    expect(screen.getByText(legalEntityFor("bid").name)).toBeInTheDocument();
    expect(screen.queryByText(/London Auction House/)).not.toBeInTheDocument();
  });
});
